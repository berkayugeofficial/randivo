import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, withTenant } from "@/db/client";
import { appointments, customers, services, staff, tenants, type ReminderStatus } from "@/db/schema";
import { audit } from "./audit";
import { decryptSecret } from "./crypto";
import { env, voiceRemindersEnabled } from "./env";
import { maskPhone } from "./phone";
import { rateLimit } from "./rate-limit";
import { formatDayLong, formatTime, localDay } from "./time";
import { notifyTenant } from "./push";
import {
  CallStartError, MAX_TRANSIENT_ERRORS, classifyFetchError, isTransientStatus, noAnswerBackoffMin, statusFromEndedReason, transientBackoffMin,
} from "./reminder-retry";

/**
 * Yapay zeka ile randevu hatirlatma aramalari.
 * Zamanlayici (/api/cron/reminders) birkac dakikada bir runReminderCycle() calistirir;
 * zamani gelen randevular veritabaninda atomik olarak "calling" durumuna alinir ve
 * sesli AI platformu uzerinden musteri aranir. Arama sirasinda asistan onay/iptal araclarini cagirir,
 * arama bitince platform "end-of-call-report" gonderir ve durum guncellenir.
 */

export type CallTarget = {
  appointmentId: string; tenantId: string; startsAt: Date; customerName: string; customerPhone: string;
  serviceName: string; staffName: string; salonName: string; timezone: string;
  apiKeyEnc: string; assistantId: string; phoneNumberId: string;
};

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** Sesli AI platformunda (Vapi) giden arama baslatir. Donus: platformun arama kimligi. */
export async function startOutboundCall(t: CallTarget): Promise<string> {
  const variables = {
    customerName: t.customerName,
    customerFirstName: firstName(t.customerName),
    salonName: t.salonName,
    appointmentId: t.appointmentId,
    appointmentDate: formatDayLong(localDay(t.startsAt, t.timezone), t.timezone),
    appointmentTime: formatTime(t.startsAt, t.timezone),
    serviceName: t.serviceName,
    staffName: t.staffName,
  };
  if (env().VOICE_OUTBOUND_DRY_RUN === "1") {
    const id = "dry_" + randomBytes(8).toString("hex");
    console.info(`[hatirlatma/dry-run] ${maskPhone(t.customerPhone)} aranacakti (${variables.appointmentDate} ${variables.appointmentTime}) -> ${id}`);
    return id;
  }
  let apiKey: string;
  try {
    apiKey = decryptSecret(t.apiKeyEnc);
  } catch {
    throw new CallStartError("kayitli API anahtari cozulemedi (APP_ENCRYPTION_KEY degismis olabilir)", false);
  }
  let res: Response;
  try {
    res = await fetch(`${env().VAPI_API_BASE}/call`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Randevu hatirlatma",
        assistantId: t.assistantId,
        phoneNumberId: t.phoneNumberId,
        customer: { number: t.customerPhone, name: t.customerName.slice(0, 40) },
        assistantOverrides: { variableValues: variables },
        metadata: { kind: "reminder", appointmentId: t.appointmentId },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw classifyFetchError(err);
  }
  const body = (await res.json().catch(() => ({}))) as { id?: unknown; message?: unknown };
  if (!res.ok || typeof body.id !== "string") {
    throw new CallStartError(
      `arama baslatilamadi (HTTP ${res.status}${typeof body.message === "string" ? `: ${body.message.slice(0, 120)}` : ""})`,
      !res.ok && isTransientStatus(res.status),
    );
  }
  return body.id.slice(0, 100);
}

type Outcome = "started" | "limited" | "retry" | "failed";

/** Basarisiz arama sonucunu kaydeder. Gecici hata ve limit, musteri aranmadigi icin deneme hakkini geri verir. */
async function record(tenantId: string, appointmentId: string, outcome: Exclude<Outcome, "started">, errorsSoFar: number) {
  const a = appointments;
  const set =
    outcome === "limited"
      ? { reminderStatus: "failed" as const, reminderAttempts: sql`greatest(${a.reminderAttempts} - 1, 0)`, reminderNextAt: sql`now() + interval '30 minutes'` }
      : outcome === "retry"
        ? {
            reminderStatus: "failed" as const,
            reminderAttempts: sql`greatest(${a.reminderAttempts} - 1, 0)`,
            reminderErrors: sql`${a.reminderErrors} + 1`,
            reminderNextAt: sql`now() + make_interval(mins => ${transientBackoffMin(errorsSoFar + 1)})`,
          }
        : // Kalici hata: ayni ayarlarla tekrar denemek bosuna
          { reminderStatus: "failed" as const, reminderNextAt: sql`'infinity'::timestamptz` };
  await withTenant(tenantId, (tx) => tx.update(a).set(set).where(eq(a.id, appointmentId)));
}

/** Tek bir hedefi arar; limitleri uygular, sonucu kaydeder. Hata firlatmaz. */
async function dial(t: CallTarget & { errors: number }): Promise<Outcome> {
  // Kotuye kullanim / maliyet korumasi: salon basina saatte 60, numara basina gunde 3 arama
  const okTenant = await rateLimit(`outbound:tenant:${t.tenantId}`, 60, 3600);
  const okPhone = await rateLimit(`outbound:phone:${t.tenantId}:${t.customerPhone}`, 3, 86400);
  if (!okTenant || !okPhone) {
    await record(t.tenantId, t.appointmentId, "limited", t.errors);
    return "limited";
  }
  try {
    const callId = await startOutboundCall(t);
    await withTenant(t.tenantId, (tx) =>
      tx.update(appointments).set({ reminderStatus: "calling", reminderCallId: callId, reminderErrors: 0 }).where(eq(appointments.id, t.appointmentId)),
    );
    return "started";
  } catch (err) {
    const e = classifyFetchError(err);
    const outcome = e.transient && t.errors + 1 < MAX_TRANSIENT_ERRORS ? "retry" : "failed";
    console.error("hatirlatma aramasi", maskPhone(t.customerPhone), outcome, e.message);
    await record(t.tenantId, t.appointmentId, outcome, t.errors);
    return outcome;
  }
}

export type CycleResult = {
  stuck: number; claimed: number; started: number; retry: number; failed: number; limited: number; alerted: number;
};

/**
 * Zamanlayicinin cagirdigi dongu:
 *  1) raporu hic gelmeyen (takili) aramalari "ulasilamadi" say
 *  2) zamani gelen hatirlatmalari ara
 *  3) sonunda ulasilamayan musteriler icin berbere bir kez bildirim gonder
 */
export async function runReminderCycle(limit = 20): Promise<CycleResult> {
  const [stuck] = await db.execute<{ n: number }>(sql`select reminder_sweep_stuck() as n`);
  const rows = await db.execute<{
    appointment_id: string; tenant_id: string; starts_at: string | Date; customer_name: string; customer_phone: string;
    service_name: string; staff_name: string; salon_name: string; timezone: string;
    api_key_enc: string; assistant_id: string; phone_number_id: string; errors: number;
  }>(sql`select * from reminder_claim(${limit})`);
  const result: CycleResult = { stuck: stuck?.n ?? 0, claimed: rows.length, started: 0, retry: 0, failed: 0, limited: 0, alerted: 0 };
  for (const r of rows) {
    const outcome = await dial({
      appointmentId: r.appointment_id, tenantId: r.tenant_id, startsAt: new Date(r.starts_at), customerName: r.customer_name,
      customerPhone: r.customer_phone, serviceName: r.service_name, staffName: r.staff_name, salonName: r.salon_name,
      timezone: r.timezone, apiKeyEnc: r.api_key_enc, assistantId: r.assistant_id, phoneNumberId: r.phone_number_id,
      errors: r.errors ?? 0,
    });
    result[outcome]++;
  }
  result.alerted = await alertUnreachable();
  return result;
}

/** Hatirlatmasi kesin basarisiz olan randevular icin salona bir kez push bildirimi gonderir. */
async function alertUnreachable(): Promise<number> {
  const rows = await db.execute<{
    appointment_id: string; tenant_id: string; starts_at: string | Date; customer_name: string; timezone: string; reminder_status: string;
  }>(sql`select * from reminder_take_unreachable(50)`);
  for (const r of rows) {
    const at = new Date(r.starts_at);
    const day = localDay(at, r.timezone);
    await notifyTenant(r.tenant_id, {
      title: r.reminder_status === "no_answer" ? "Müşteriye ulaşılamadı" : "Hatırlatma araması yapılamadı",
      body: `${firstName(r.customer_name)} · ${formatDayLong(day, r.timezone)} ${formatTime(at, r.timezone)}. WhatsApp'tan yazabilirsiniz.`,
      url: `/panel?gun=${day}`,
      tag: `reminder-${r.appointment_id}`,
    });
  }
  return rows.length;
}

const HEARTBEAT = "reminders";

/** Zamanlayicinin her calismasini kaydeder (panelde ve /api/health'te gosterilir). Hata firlatmaz. */
export async function recordHeartbeat(ok: boolean, result: object, error?: string) {
  await db
    .execute(sql`select job_heartbeat_record(${HEARTBEAT}, ${ok}, ${JSON.stringify(result)}::jsonb, ${error ?? null})`)
    .catch((err) => console.error("heartbeat kaydedilemedi", (err as Error).message));
}

export type SchedulerHealth = {
  lastRunAt: Date | null; lastOkAt: Date | null; lastError: string | null; reminderTenants: number;
  /** Zamanlayici 15 dakikadir basariyla calismadi (ya da hic calismadi) */
  stale: boolean;
};

export const STALE_AFTER_MS = 15 * 60_000;

export async function schedulerHealth(now = new Date()): Promise<SchedulerHealth> {
  const [r] = await db.execute<{
    last_run_at: string | Date | null; last_ok_at: string | Date | null; last_error: string | null; reminder_tenants: number;
  }>(sql`select * from job_heartbeat_get(${HEARTBEAT})`);
  const lastRunAt = r?.last_run_at ? new Date(r.last_run_at) : null;
  const lastOkAt = r?.last_ok_at ? new Date(r.last_ok_at) : null;
  return {
    lastRunAt, lastOkAt, lastError: r?.last_error ?? null, reminderTenants: r?.reminder_tenants ?? 0,
    stale: !lastOkAt || now.getTime() - lastOkAt.getTime() > STALE_AFTER_MS,
  };
}

export class ReminderError extends Error {}

/** Panelden "simdi hatirlat" ile elle arama. */
export async function remindNow(tenantId: string, userId: string, appointmentId: string) {
  if (!voiceRemindersEnabled()) throw new ReminderError("Yapay zeka hatırlatma aramaları şu an devre dışı");
  const target = await withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({
        startsAt: appointments.startsAt, status: appointments.status, reminderStatus: appointments.reminderStatus,
        reminderLastAt: appointments.reminderLastAt,
        customerName: customers.name, customerPhone: customers.phone, optOut: customers.reminderOptOut,
        serviceName: services.name, staffName: staff.name,
        salonName: tenants.name, timezone: tenants.timezone,
        apiKeyEnc: tenants.outboundApiKeyEnc, assistantId: tenants.outboundAssistantId, phoneNumberId: tenants.outboundPhoneNumberId,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .innerJoin(tenants, eq(tenants.id, appointments.tenantId))
      .where(eq(appointments.id, appointmentId));
    if (!row) throw new ReminderError("Randevu bulunamadı");
    if (row.status !== "booked") throw new ReminderError("Sadece bekleyen randevular için arama yapılabilir");
    if (row.startsAt.getTime() < Date.now() + 15 * 60_000) throw new ReminderError("Randevuya çok az kaldı");
    if (row.optOut) throw new ReminderError("Müşteri hatırlatma araması istemediğini belirtmiş");
    if (!row.apiKeyEnc || !row.assistantId || !row.phoneNumberId) throw new ReminderError("Önce Yönetim → Randevu hatırlatma ayarlarını tamamlayın");
    if (row.reminderStatus === "calling" && row.reminderLastAt && row.reminderLastAt.getTime() > Date.now() - 5 * 60_000) {
      throw new ReminderError("Bu müşteri şu anda aranıyor");
    }
    await tx.update(appointments)
      .set({
        reminderStatus: "calling", reminderAttempts: sql`${appointments.reminderAttempts} + 1`, reminderLastAt: new Date(), reminderCallId: null,
        reminderNextAt: null, reminderErrors: 0, reminderAlertedAt: null,
      })
      .where(eq(appointments.id, appointmentId));
    await audit(tx, { tenantId, userId, action: "reminder.manual", entity: "appointment", entityId: appointmentId });
    return { ...row, apiKeyEnc: row.apiKeyEnc, assistantId: row.assistantId, phoneNumberId: row.phoneNumberId };
  });
  const outcome = await dial({ appointmentId, tenantId, ...target, errors: 0 });
  if (outcome === "limited") throw new ReminderError("Arama limiti doldu, daha sonra tekrar deneyin");
  if (outcome === "retry") throw new ReminderError("Arama platformuna şu an ulaşılamıyor; birkaç dakika içinde otomatik tekrar denenecek");
  if (outcome === "failed") throw new ReminderError("Arama başlatılamadı. Hatırlatma ayarlarını kontrol edin");
}

/** Platformdan gelen arama sonu raporu: hala "calling" ise sonucu kaydet, ulasilamadiysa tekrar denemeyi planla. */
export async function handleCallEnded(tenantId: string, callId: string, endedReason: string) {
  const status: ReminderStatus = statusFromEndedReason(endedReason);
  const a = appointments;
  await withTenant(tenantId, (tx) =>
    tx.update(a)
      .set({
        reminderStatus: status,
        reminderNextAt: status === "reached"
          ? null
          : sql`now() + make_interval(mins => case when ${a.reminderAttempts} <= 1 then ${noAnswerBackoffMin(1)} else ${noAnswerBackoffMin(2)} end)`,
      })
      .where(and(eq(a.reminderCallId, callId), eq(a.reminderStatus, "calling"))),
  );
}
