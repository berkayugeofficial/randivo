import "server-only";
import { and, asc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { appointments, blockedPhones, customers, services, staff, tenants, timeOff, workingHours } from "@/db/schema";
import { computeSlots, type Slot } from "./availability";
import { outcomeButtons } from "./appointment-status";
import { addDays, formatDayLong, formatTime, localDay, weekdayOf, zonedToUtc } from "./time";
import { audit } from "./audit";
import { notifyTenant } from "./push";
import { maskPhone } from "./phone";
import { sameName } from "./names";

export class BookingError extends Error {
  constructor(public code: "slot_taken" | "not_found" | "outside_hours" | "in_past" | "name_required" | "not_allowed" | "blocked", message: string) {
    super(message);
  }
}

/** Numara bu salonda engelli mi (RLS: sadece aktif salonun listesi gorunur) */
export async function isPhoneBlocked(tx: Tx, phone: string): Promise<boolean> {
  const [row] = await tx.select({ phone: blockedPhones.phone }).from(blockedPhones).where(eq(blockedPhones.phone, phone));
  return !!row;
}

export async function getTenantSettings(tx: Tx, tenantId: string) {
  const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new BookingError("not_found", "Salon bulunamadı");
  return t;
}

/** Bir gun icin bos saatleri hesaplar (tx kiraci baglaminda olmali). */
export async function findSlots(
  tx: Tx,
  tenantId: string,
  /** excludeId: saati degistirilen randevu (kendi eski saati dolu sayilmaz) */
  p: { day: string; serviceId: string; staffId?: string; now?: Date; excludeId?: string },
): Promise<Slot[]> {
  const t = await getTenantSettings(tx, tenantId);
  const [svc] = await tx.select().from(services).where(and(eq(services.id, p.serviceId), eq(services.active, true)));
  if (!svc) throw new BookingError("not_found", "Hizmet bulunamadı");

  const staffRows = await tx
    .select({ id: staff.id })
    .from(staff)
    .where(p.staffId ? and(eq(staff.active, true), eq(staff.id, p.staffId)) : eq(staff.active, true));
  const staffIds = staffRows.map((s) => s.id);
  if (!staffIds.length) return [];

  const hours = await tx
    .select({ staffId: workingHours.staffId, startMin: workingHours.startMin, endMin: workingHours.endMin })
    .from(workingHours)
    .where(eq(workingHours.weekday, weekdayOf(p.day)));

  // Gunun tamamini kapsayan pencere (yerel gun sinirlari)
  const from = zonedToUtc(p.day, 0, t.timezone);
  const to = zonedToUtc(addDays(p.day, 1), 0, t.timezone);

  const appts = await tx
    .select({ staffId: appointments.staffId, start: appointments.startsAt, end: appointments.endsAt })
    .from(appointments)
    .where(and(
      eq(appointments.status, "booked"), lt(appointments.startsAt, to), gt(appointments.endsAt, from),
      p.excludeId ? ne(appointments.id, p.excludeId) : undefined,
    ));
  const offs = await tx
    .select({ staffId: timeOff.staffId, start: timeOff.startsAt, end: timeOff.endsAt })
    .from(timeOff)
    .where(and(lt(timeOff.startsAt, to), gt(timeOff.endsAt, from)));

  return computeSlots({
    day: p.day, tz: t.timezone, stepMin: t.slotStepMin, durationMin: svc.durationMin,
    now: p.now ?? new Date(), staffIds, hours, busy: [...appts, ...offs],
  });
}

export type CreateInput = {
  serviceId: string;
  staffId?: string; // verilmezse uygun ilk berber secilir
  startsAt: Date;
  /** Bos ise numara kayitli olmali; kayitli isim kullanilir */
  customerName: string | null;
  customerPhone: string; // E.164
  notes?: string | null;
  source: "panel" | "voice" | "web";
  createdBy?: string | null;
  enforceHours: boolean; // sesli asistan icin true: sadece calisma saatleri icinde
  /** Online randevu: musterinin randevusunu yonetme baglantisinin SHA-256 ozeti */
  manageTokenHash?: string;
};

export type CreatedAppointment = {
  id: string; startsAt: Date; endsAt: Date; staffId: string; staffName: string; serviceName: string;
};

/**
 * Randevu olusturur. Cakisma kontrolu veritabanindaki exclusion constraint ile garanti edilir;
 * ayni anda gelen iki istekten sadece biri basarili olur.
 */
export async function createAppointment(tenantId: string, input: CreateInput): Promise<CreatedAppointment> {
  const result = await withTenant(tenantId, async (tx) => {
    const t = await getTenantSettings(tx, tenantId);
    const [svc] = await tx.select().from(services).where(and(eq(services.id, input.serviceId), eq(services.active, true)));
    if (!svc) throw new BookingError("not_found", "Hizmet bulunamadı");
    if (input.startsAt.getTime() < Date.now() - 5 * 60_000) throw new BookingError("in_past", "Geçmiş bir saate randevu verilemez");
    // Salonun engelledigi numara: online ve telefon asistanindan randevu alamaz (panelden salon kendisi verebilir)
    if (input.source !== "panel" && (await isPhoneBlocked(tx, input.customerPhone))) {
      throw new BookingError("blocked", "Bu numarayla randevu alınamıyor. Lütfen salonla iletişime geçin.");
    }

    let staffId = input.staffId;
    if (input.enforceHours || !staffId) {
      const day = localDay(input.startsAt, t.timezone);
      const slots = await findSlots(tx, tenantId, { day, serviceId: svc.id, staffId });
      const match = slots.find((s) => s.startsAt.getTime() === input.startsAt.getTime());
      if (!match) {
        if (input.enforceHours) throw new BookingError("outside_hours", "Bu saat uygun değil");
        throw new BookingError("slot_taken", "Bu saatte boş berber yok");
      }
      staffId = match.staffId;
    }

    const [st] = await tx.select().from(staff).where(and(eq(staff.id, staffId!), eq(staff.active, true)));
    if (!st) throw new BookingError("not_found", "Berber bulunamadı");

    // Musteri: telefon numarasina gore bul ya da olustur. Kayitli isim korunur (ice aktarilan rehber ismi gibi).
    let cust: { id: string; name: string } | undefined;
    if (input.customerName) {
      [cust] = await tx
        .insert(customers)
        .values({ tenantId, name: input.customerName, phone: input.customerPhone })
        .onConflictDoUpdate({ target: [customers.tenantId, customers.phone], set: { phone: sql`excluded.phone` } })
        .returning({ id: customers.id, name: customers.name });
    } else {
      [cust] = await tx.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.phone, input.customerPhone));
      if (!cust) throw new BookingError("name_required", "Müşteri adı gerekli");
    }
    // Kayitli numaradan farkli bir isimle randevu alindiysa (or. esinin telefonundan arayan) nota ekle
    const spoken = input.customerName && sameName(input.customerName, cust!.name) ? null : input.customerName;
    const notes = [spoken ? `Randevuyu alan: ${spoken}` : null, input.notes].filter(Boolean).join(" · ") || null;

    const endsAt = new Date(input.startsAt.getTime() + svc.durationMin * 60_000);
    let row;
    try {
      [row] = await tx
        .insert(appointments)
        .values({
          tenantId, staffId: st.id, customerId: cust!.id, serviceId: svc.id, startsAt: input.startsAt, endsAt,
          priceCents: svc.priceCents,
          source: input.source, notes, createdBy: input.createdBy ?? null, manageTokenHash: input.manageTokenHash ?? null,
        })
        .returning({ id: appointments.id });
    } catch (err) {
      if (pgCode(err) === "23P01") throw new BookingError("slot_taken", "Bu saat az önce doldu");
      throw err;
    }
    await audit(tx, {
      tenantId, userId: input.createdBy, action: "appointment.create", entity: "appointment", entityId: row!.id,
      meta: { source: input.source, phone: maskPhone(input.customerPhone) },
    });
    return {
      tz: t.timezone,
      appt: { id: row!.id, startsAt: input.startsAt, endsAt, staffId: st.id, staffName: st.name, serviceName: svc.name },
      customerName: spoken ? `${cust!.name} (${spoken})` : cust!.name,
    };
  });

  // Commit sonrasi bildirim (transaction'i bekletmez)
  const { appt, tz } = result;
  void notifyTenant(tenantId, {
    title: input.source === "voice" ? "Yeni randevu · Telefon asistanı" : input.source === "web" ? "Yeni randevu · Online" : "Yeni randevu",
    body: `${result.customerName} - ${appt.serviceName}, ${formatDayLong(localDay(appt.startsAt, tz), tz)} ${formatTime(appt.startsAt, tz)} (${appt.staffName})`,
    url: `/panel?gun=${localDay(appt.startsAt, tz)}`,
    tag: `appt-${appt.id}`,
  });
  return appt;
}

export async function setAppointmentStatus(
  tenantId: string,
  userId: string | null,
  id: string,
  status: "booked" | "completed" | "cancelled" | "no_show",
  via: "panel" | "voice" | "web" = "panel",
) {
  const res = await withTenant(tenantId, async (tx) => {
    const [before] = await tx.select().from(appointments).where(eq(appointments.id, id));
    if (!before) throw new BookingError("not_found", "Randevu bulunamadı");
    // Sonuc sadece bekleyen randevuya ve saati geldiyse girilir (ekrandaki dugmelerle ayni kural; istek elle de gonderilse)
    if (status === "completed" || status === "no_show") {
      if (before.status !== "booked") throw new BookingError("not_allowed", "Önce randevuyu geri alın");
      const can = outcomeButtons(before.startsAt, new Date());
      if (status === "completed" && !can.complete) throw new BookingError("not_allowed", "Randevu saati gelmeden tamamlandı yapılamaz");
      if (status === "no_show" && !can.noShow) throw new BookingError("not_allowed", "Randevu saati gelmeden gelmedi yapılamaz");
    }
    if (status === before.status) return { before, tz: (await getTenantSettings(tx, tenantId)).timezone };
    try {
      await tx.update(appointments).set({ status }).where(eq(appointments.id, id));
    } catch (err) {
      if (pgCode(err) === "23P01") throw new BookingError("slot_taken", "Bu saat artık dolu, randevu geri alınamaz");
      throw err;
    }
    await audit(tx, { tenantId, userId, action: `appointment.${status}`, entity: "appointment", entityId: id, meta: { via } });
    const t = await getTenantSettings(tx, tenantId);
    return { before, tz: t.timezone };
  });
  if (status === "cancelled" && res.before.status === "booked") {
    void notifyTenant(tenantId, {
      title: "Randevu iptal edildi",
      body: `${formatDayLong(localDay(res.before.startsAt, res.tz), res.tz)} ${formatTime(res.before.startsAt, res.tz)}${via === "voice" ? " (telefonla)" : via === "web" ? " (müşteri online iptal etti)" : ""}`,
      url: `/panel?gun=${localDay(res.before.startsAt, res.tz)}`,
    });
  }
}

export type RescheduleInput = {
  startsAt: Date;
  /** Verilmezse randevunun mevcut berberi */
  staffId?: string;
  /** true: sadece calisma saatleri icindeki bos saatlere (musteri ve "Elle saat gir" kapaliyken panel) */
  enforceHours: boolean;
  userId: string | null;
  via: "panel" | "web";
};

/**
 * Randevunun saatini (ve istenirse berberini) degistirir. Hizmet ve sure ayni kalir.
 * Hatirlatma durumu sifirlanir ki yeni saat icin tekrar hatirlatma gitsin; musteri kendisi degistirdiyse
 * yeni saati zaten bildigi icin "Gelecegim" sayilir.
 * Not: SMS durumu sifirlandigi icin bu randevunun eski SMS'i aylik sayaca artik girmez (kota yaklasiktir).
 */
export async function rescheduleAppointment(tenantId: string, id: string, input: RescheduleInput) {
  const res = await withTenant(tenantId, async (tx) => {
    const t = await getTenantSettings(tx, tenantId);
    const [a] = await tx.select().from(appointments).where(eq(appointments.id, id));
    if (!a) throw new BookingError("not_found", "Randevu bulunamadı");
    if (a.status !== "booked") throw new BookingError("not_found", "Sadece bekleyen randevuların saati değiştirilebilir");
    if (input.startsAt.getTime() < Date.now() - 5 * 60_000) throw new BookingError("in_past", "Geçmiş bir saate randevu verilemez");
    const staffId = input.staffId ?? a.staffId;

    if (input.enforceHours) {
      const day = localDay(input.startsAt, t.timezone);
      const slots = await findSlots(tx, tenantId, { day, serviceId: a.serviceId, staffId, excludeId: a.id });
      if (!slots.some((s) => s.startsAt.getTime() === input.startsAt.getTime())) {
        throw new BookingError("slot_taken", "Bu saat dolu ya da çalışma saatleri dışında");
      }
    }
    const [st] = await tx.select().from(staff).where(and(eq(staff.id, staffId), eq(staff.active, true)));
    if (!st) throw new BookingError("not_found", "Berber bulunamadı");

    const endsAt = new Date(input.startsAt.getTime() + (a.endsAt.getTime() - a.startsAt.getTime()));
    const byCustomer = input.via === "web";
    try {
      await tx.update(appointments).set({
        startsAt: input.startsAt, endsAt, staffId,
        confirmedAt: byCustomer ? new Date() : null,
        reminderStatus: byCustomer ? "confirmed" : null,
        reminderAttempts: 0, reminderNextAt: null, reminderErrors: 0, reminderAlertedAt: null, reminderCallId: null,
        smsStatus: null, smsAttempts: 0, smsNextAt: null, waRemindedAt: null,
      }).where(eq(appointments.id, id));
    } catch (err) {
      if (pgCode(err) === "23P01") throw new BookingError("slot_taken", "Bu saat az önce doldu");
      throw err;
    }
    await audit(tx, {
      tenantId, userId: input.userId, action: "appointment.reschedule", entity: "appointment", entityId: id,
      meta: { via: input.via, from: a.startsAt.toISOString(), to: input.startsAt.toISOString() },
    });
    return { tz: t.timezone, from: a.startsAt, staffName: st.name };
  });

  if (input.via === "web") {
    const { tz, from } = res;
    void notifyTenant(tenantId, {
      title: "Randevu saati değişti · Müşteri",
      body: `${formatDayLong(localDay(from, tz), tz)} ${formatTime(from, tz)} → ${formatDayLong(localDay(input.startsAt, tz), tz)} ${formatTime(input.startsAt, tz)} (${res.staffName})`,
      url: `/panel?gun=${localDay(input.startsAt, tz)}`,
      tag: `appt-${id}`,
    });
  }
  return { day: localDay(input.startsAt, res.tz) };
}

/** Telefon numarasina ait gelecek randevular (sesli asistan iptal akisi icin) */
export async function upcomingForPhone(tx: Tx, phone: string) {
  return tx
    .select({
      id: appointments.id, startsAt: appointments.startsAt, serviceName: services.name, staffName: staff.name,
    })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(and(eq(customers.phone, phone), eq(appointments.status, "booked"), gt(appointments.startsAt, new Date())))
    .orderBy(asc(appointments.startsAt))
    .limit(5);
}

export function pgCode(err: unknown): string | undefined {
  let e: unknown = err;
  for (let i = 0; i < 3 && e; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}
