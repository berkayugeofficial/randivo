import "server-only";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, customers, services, staff, workingHours } from "@/db/schema";
import { BookingError, createAppointment, findSlots, getTenantSettings, setAppointmentStatus, upcomingForPhone } from "./booking";
import { normalizePhone } from "./phone";
import { voiceDayError, voiceLastDay, voiceSearchDays } from "./voice-rules";
import { limit } from "./rate-limit";
import { logEvent } from "./logger";
import { addDays, formatDayLong, formatTime, hhmmToMinutes, isValidDay, localDay, minutesToHHMM, todayIn, zonedToUtc } from "./time";

/**
 * Sesli asistanin cagirdigi araclar. Sonuclar LLM'in okuyup musteriye aktaracagi kisa Turkce metinlerdir.
 * Guvenlik: her arac kiraci baglaminda calisir; iptal/listeleme sadece arayan numaraya ait randevularda yapilir.
 */
export type VoiceCtx = { tenantId: string; callerPhone: string | null };

const fold = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/\s+/g, " ").trim();

function resolveByName<T extends { id: string; name: string }>(list: T[], q: string | undefined): T | T[] | null {
  if (!q) return null;
  const byId = list.find((x) => x.id === q);
  if (byId) return byId;
  const f = fold(q);
  const exact = list.filter((x) => fold(x.name) === f);
  if (exact.length === 1) return exact[0]!;
  const partial = list.filter((x) => fold(x.name).includes(f) || f.includes(fold(x.name)));
  if (partial.length === 1) return partial[0]!;
  return partial.length ? partial : [];
}

function parseDay(input: string, tz: string): string | null {
  const v = fold(input);
  const today = todayIn(tz);
  if (["bugun", "today"].includes(v)) return today;
  if (["yarin", "tomorrow"].includes(v)) return addDays(today, 1);
  if (["obur gun", "ertesi gun"].includes(v)) return addDays(today, 2);
  return isValidDay(input) ? input : null;
}

const str = (max: number) => z.string().trim().min(1).max(max);
export const toolSchemas = {
  get_salon_info: z.object({}).passthrough(),
  check_availability: z.object({ date: str(20), service: str(120), staff: z.string().trim().max(120).optional() }),
  book_appointment: z.object({
    date: str(20), time: str(5), service: str(120),
    customer_name: z.string().trim().max(120).optional().transform((v) => v || undefined),
    customer_phone: z.string().trim().max(32).optional(), staff: z.string().trim().max(120).optional(),
  }),
  find_appointments: z.object({}).passthrough(),
  cancel_appointment: z.object({ appointment_id: z.string().uuid() }),
  // Hatirlatma aramasi icin
  confirm_appointment: z.object({ appointment_id: z.string().uuid() }),
  opt_out_reminders: z.object({}).passthrough(),
} as const;
export type ToolName = keyof typeof toolSchemas;
export const isToolName = (n: string): n is ToolName => n in toolSchemas;

async function catalog(tenantId: string) {
  return withTenant(tenantId, async (tx) => ({
    tenant: await getTenantSettings(tx, tenantId),
    services: await tx.select({ id: services.id, name: services.name, durationMin: services.durationMin, priceCents: services.priceCents })
      .from(services).where(eq(services.active, true)).orderBy(asc(services.name)),
    staff: await tx.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt)),
  }));
}

/**
 * Saat listesini sesli okumaya uygun araliklara cevirir:
 * ["09:00","09:15","09:30","11:00"] -> "09:00 ile 09:30 arasi (15 dakikada bir), 11:00"
 */
export function summarizeTimes(times: string[], stepMin: number): string {
  const mins = [...new Set(times)].map((t) => hhmmToMinutes(t)!).sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const m of mins) {
    const last = runs[runs.length - 1];
    if (last && m - last[1] === stepMin) last[1] = m;
    else runs.push([m, m]);
  }
  return runs
    .map(([a, b]) =>
      a === b ? minutesToHHMM(a)
      : b - a === stepMin ? `${minutesToHHMM(a)}, ${minutesToHHMM(b)}`
      : `${minutesToHHMM(a)} ile ${minutesToHHMM(b)} arasi`,
    )
    .join("; ") + (runs.some(([a, b]) => b - a > stepMin) ? ` (baslangic saatleri ${stepMin} dakikada bir)` : "");
}

export async function runTool(ctx: VoiceCtx, name: ToolName, rawArgs: unknown): Promise<string> {
  const parsed = toolSchemas[name].safeParse(rawArgs ?? {});
  if (!parsed.success) return `HATA: eksik veya gecersiz parametre (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}).`;
  const args = parsed.data as Record<string, string | undefined>;

  try {
    switch (name) {
      case "get_salon_info": {
        const c = await catalog(ctx.tenantId);
        const tz = c.tenant.timezone;
        const today = todayIn(tz);
        const hours = await withTenant(ctx.tenantId, (tx) => tx.select().from(workingHours));
        const days = ["Pazar", "Pazartesi", "Sali", "Carsamba", "Persembe", "Cuma", "Cumartesi"];
        const open = [1, 2, 3, 4, 5, 6, 0].map((w) => {
          const hs = hours.filter((h) => h.weekday === w);
          if (!hs.length) return `${days[w]}: kapali`;
          const s = Math.min(...hs.map((h) => h.startMin));
          const e = Math.max(...hs.map((h) => h.endMin));
          return `${days[w]}: ${minutesToHHMM(s)}-${minutesToHHMM(e)}`;
        });
        return [
          `Salon: ${c.tenant.name}.`,
          `Bugun ${today} (${formatDayLong(today, tz)}), saat ${formatTime(new Date(), tz)}.`,
          `Telefonla en fazla 1 hafta sonrasina randevu verilir: son gun ${voiceLastDay(today)} (${formatDayLong(voiceLastDay(today), tz)}).`,
          `Hizmetler: ${c.services.map((s) => `${s.name} (${s.durationMin} dk, ${s.priceCents / 100} TL)`).join("; ") || "tanimli degil"}.`,
          `Berberler: ${c.staff.map((s) => s.name).join(", ")}.`,
          `Calisma saatleri: ${open.join("; ")}.`,
          `Odeme salonda nakit yapilir.`,
          ctx.callerPhone ? `Arayan numara: ${ctx.callerPhone}.` : `Arayan numara gizli; randevu icin telefon numarasi sorulmali.`,
          await callerLine(ctx),
        ].filter(Boolean).join("\n");
      }

      case "check_availability": {
        const c = await catalog(ctx.tenantId);
        const tz = c.tenant.timezone;
        const day = parseDay(args.date!, tz);
        if (!day) return "HATA: tarih YYYY-AA-GG biciminde olmali (or. 2026-11-25).";
        const today = todayIn(tz);
        const dayErr = voiceDayError(day, today);
        if (dayErr) return dayErr;
        const svc = resolveByName(c.services, args.service);
        if (!svc || Array.isArray(svc)) return pickMsg("hizmet", Array.isArray(svc) && svc.length ? svc : c.services);
        let staffId: string | undefined;
        if (args.staff && !/fark etmez|farketmez|herhangi/i.test(args.staff)) {
          const st = resolveByName(c.staff, args.staff);
          if (!st || Array.isArray(st)) return pickMsg("berber", Array.isArray(st) && st.length ? st : c.staff);
          staffId = st.id;
        }
        // Istenen gun dolu ise en yakin musait gunu oner (telefonla verilebilecek son gune kadar)
        for (const d of voiceSearchDays(day, today)) {
          const slots = await withTenant(ctx.tenantId, (tx) => findSlots(tx, ctx.tenantId, { day: d, serviceId: svc.id, staffId }));
          const times = [...new Set(slots.filter((s) => localDay(s.startsAt, tz) === d).map((s) => formatTime(s.startsAt, tz)))];
          if (times.length) {
            const head = d === day ? `${d} (${formatDayLong(d, tz)})` : `Istenen gun (${day}) dolu. En yakin musait gun ${d} (${formatDayLong(d, tz)})`;
            return `${head} icin ${svc.name} (${svc.durationMin} dk) baslayabilecek bos saatler: ${summarizeTimes(times, c.tenant.slotStepMin)}.`;
          }
        }
        return `${day} ile ${voiceLastDay(today)} arasinda ${svc.name} icin bos saat yok. Telefonla en fazla 1 hafta sonrasina randevu verilebilir; musteriyi daha sonra tekrar aramaya yonlendirin.`;
      }

      case "book_appointment": {
        const c = await catalog(ctx.tenantId);
        const tz = c.tenant.timezone;
        const day = parseDay(args.date!, tz);
        const min = hhmmToMinutes(args.time!.padStart(5, "0"));
        if (!day || min === null) return "HATA: tarih YYYY-AA-GG, saat SS:DD biciminde olmali.";
        const dayErr = voiceDayError(day, todayIn(tz));
        if (dayErr) return dayErr;
        const svc = resolveByName(c.services, args.service);
        if (!svc || Array.isArray(svc)) return pickMsg("hizmet", Array.isArray(svc) && svc.length ? svc : c.services);
        let staffId: string | undefined;
        if (args.staff && !/fark etmez|farketmez|herhangi/i.test(args.staff)) {
          const st = resolveByName(c.staff, args.staff);
          if (!st || Array.isArray(st)) return pickMsg("berber", Array.isArray(st) && st.length ? st : c.staff);
          staffId = st.id;
        }
        const phone = args.customer_phone ? normalizePhone(args.customer_phone) : ctx.callerPhone;
        if (!phone) return "HATA: gecerli bir telefon numarasi gerekli. Musteriden numarasini isteyin.";
        // Ayni numaradan art arda randevu spam'ini engelle
        if (!(await limit("voiceBookPerCaller", `${ctx.tenantId}:${phone}`))) {
          return "Bu numaradan kisa surede cok fazla randevu istendi. Musteriyi salonu daha sonra aramaya yonlendirin.";
        }
        const appt = await createAppointment(ctx.tenantId, {
          serviceId: svc.id, staffId, startsAt: zonedToUtc(day, min, tz),
          customerName: args.customer_name ?? null, customerPhone: phone, source: "voice", enforceHours: true,
        });
        return `TAMAM: Randevu olusturuldu. ${formatDayLong(day, tz)} saat ${formatTime(appt.startsAt, tz)}, ${appt.serviceName}, berber ${appt.staffName}. Randevu no: ${appt.id.slice(0, 8)}.`;
      }

      case "find_appointments": {
        if (!ctx.callerPhone) return "Arayan numara gizli oldugu icin randevular sorgulanamaz. Musteri salonu numarasi gorunur sekilde aramali.";
        const tz = (await catalog(ctx.tenantId)).tenant.timezone;
        const list = await withTenant(ctx.tenantId, (tx) => upcomingForPhone(tx, ctx.callerPhone!));
        if (!list.length) return "Bu numaraya ait gelecek randevu yok.";
        return "Gelecek randevular:\n" + list
          .map((a) => `- id=${a.id}: ${formatDayLong(localDay(a.startsAt, tz), tz)} ${formatTime(a.startsAt, tz)}, ${a.serviceName}, ${a.staffName}`)
          .join("\n");
      }

      case "cancel_appointment": {
        if (!ctx.callerPhone) return "Arayan numara gizli oldugu icin iptal yapilamaz.";
        const owned = await ownedAppointment(ctx, args.appointment_id!);
        if (!owned) return "Bu numaraya ait boyle aktif bir randevu bulunamadi.";
        await setAppointmentStatus(ctx.tenantId, null, owned.id, "cancelled", "voice");
        if (owned.reminderStatus) {
          await withTenant(ctx.tenantId, (tx) => tx.update(appointments).set({ reminderStatus: "cancelled" }).where(eq(appointments.id, owned.id)));
        }
        return "TAMAM: Randevu iptal edildi.";
      }

      case "confirm_appointment": {
        if (!ctx.callerPhone) return "Numara bilinmedigi icin onay kaydedilemedi.";
        const owned = await ownedAppointment(ctx, args.appointment_id!);
        if (!owned) return "Bu numaraya ait boyle aktif bir randevu bulunamadi.";
        await withTenant(ctx.tenantId, (tx) =>
          tx.update(appointments).set({ reminderStatus: "confirmed", confirmedAt: new Date() }).where(eq(appointments.id, owned.id)),
        );
        return "TAMAM: Randevu onaylandi. Musteriye tesekkur et ve gorusmeyi bitir.";
      }

      case "opt_out_reminders": {
        if (!ctx.callerPhone) return "Numara bilinmedigi icin kaydedilemedi.";
        await withTenant(ctx.tenantId, async (tx) => {
          await tx.update(customers).set({ reminderOptOut: true }).where(eq(customers.phone, ctx.callerPhone!));
          await tx.update(appointments).set({ reminderStatus: "opted_out" })
            .where(and(eq(appointments.reminderStatus, "calling"), sql`${appointments.customerId} in (select id from customers where phone = ${ctx.callerPhone})`));
        });
        return "TAMAM: Bu numara bir daha hatirlatma icin aranmayacak. Musteriye bunu bildir, ozur dile ve gorusmeyi bitir.";
      }
    }
  } catch (err) {
    if (err instanceof BookingError) {
      if (err.code === "blocked") return "HATA: bu numaraya salon randevu vermiyor. Randevu olusturma; musteriye kibarca telefonla randevu verilemedigini, salonla yuz yuze gorusmesini soyle. Sebep belirtme.";
      if (err.code === "name_required") return "HATA: bu numara kayitli degil; musterinin adini sorup customer_name ile tekrar cagir.";
      return err.code === "slot_taken" || err.code === "outside_hours"
        ? "Bu saat artik uygun degil. check_availability ile yeniden bos saatleri sorgulayip musteriye baska saat onerin."
        : `Islem yapilamadi: ${err.message}.`;
    }
    void logEvent({ code: "voice.tool", source: "telefon-asistani", tenantId: ctx.tenantId, error: err, detail: { arac: name } });
    return "Sistemde gecici bir sorun olustu. Musteriden ozur dileyip salonu daha sonra aramasini isteyin.";
  }
}

/** Sadece arayan numaraya ait aktif randevu (baskasinin randevusu onaylanamaz/iptal edilemez) */
async function ownedAppointment(ctx: VoiceCtx, id: string) {
  return withTenant(ctx.tenantId, async (tx) => {
    const [row] = await tx.select({ id: appointments.id, reminderStatus: appointments.reminderStatus })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(
        eq(appointments.id, id), eq(customers.phone, ctx.callerPhone!), eq(appointments.status, "booked"),
        gt(appointments.startsAt, new Date()), // gecmis randevu telefonla onaylanamaz/iptal edilemez
      ));
    return row;
  });
}

function pickMsg(kind: string, options: { name: string }[]) {
  return `HATA: ${kind} anlasilamadi. Secenekler: ${options.map((o) => o.name).join(", ") || "yok"}. Musteriye sorun.`;
}

/**
 * Arayan kayitli musteriyse asistana adini ve son ziyaretini bildirir;
 * boylece musteriyi adiyla karsilar ve ismini tekrar sormaz.
 */
async function callerLine(ctx: VoiceCtx): Promise<string | null> {
  if (!ctx.callerPhone) return null;
  const row = await withTenant(ctx.tenantId, async (tx) => {
    const [c] = await tx.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.phone, ctx.callerPhone!));
    if (!c) return null;
    const [last] = await tx
      .select({ startsAt: appointments.startsAt, service: services.name })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(eq(appointments.customerId, c.id), eq(appointments.status, "completed")))
      .orderBy(desc(appointments.startsAt))
      .limit(1);
    return { name: c.name, last };
  });
  if (!row) return "Arayan yeni bir musteri (kayitli degil); randevu icin adini sor.";
  const tz = (await catalog(ctx.tenantId)).tenant.timezone;
  return [
    `Arayan KAYITLI musteri: ${row.name}. Ona adiyla hitap et (or. "${row.name.split(" ")[0]} Bey/Hanim") ve adini tekrar sorma;`,
    `book_appointment cagrisinda customer_name bos birakilabilir. Baska biri adina aliyorsa o kisinin adini customer_name olarak gonder.`,
    row.last ? `Son ziyareti: ${formatDayLong(localDay(row.last.startsAt, tz), tz)}, ${row.last.service}.` : "",
  ].join(" ").trim();
}

/** Arayan numara: platformdan gelen ham deger -> E.164 ya da null (gizli numara) */
export function callerFrom(raw: unknown): string | null {
  return typeof raw === "string" ? normalizePhone(raw) : null;
}
