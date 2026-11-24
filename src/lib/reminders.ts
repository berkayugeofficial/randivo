import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, withTenant } from "@/db/client";
import { appointments, customers, services, staff, tenants, type ReminderStatus } from "@/db/schema";
import { audit } from "./audit";
import { decryptSecret } from "./crypto";
import { env } from "./env";
import { maskPhone } from "./phone";
import { rateLimit } from "./rate-limit";
import { formatDayLong, formatTime, localDay } from "./time";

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
  const res = await fetch(`${env().VAPI_API_BASE}/call`, {
    method: "POST",
    headers: { Authorization: `Bearer ${decryptSecret(t.apiKeyEnc)}`, "Content-Type": "application/json" },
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
  const body = (await res.json().catch(() => ({}))) as { id?: unknown; message?: unknown };
  if (!res.ok || typeof body.id !== "string") {
    throw new Error(`arama baslatilamadi (HTTP ${res.status}${typeof body.message === "string" ? `: ${body.message.slice(0, 120)}` : ""})`);
  }
  return body.id.slice(0, 100);
}

async function setStatus(tenantId: string, appointmentId: string, s: { status: ReminderStatus; callId?: string | null }) {
  await withTenant(tenantId, (tx) =>
    tx.update(appointments)
      .set({ reminderStatus: s.status, ...(s.callId !== undefined ? { reminderCallId: s.callId } : {}) })
      .where(eq(appointments.id, appointmentId)),
  );
}

/** Tek bir hedefi arar; limitleri uygular, sonucu kaydeder. Hata firlatmaz. */
async function dial(t: CallTarget): Promise<"started" | "limited" | "failed"> {
  // Kotuye kullanim / maliyet korumasi: salon basina saatte 60, numara basina gunde 3 arama
  const okTenant = await rateLimit(`outbound:tenant:${t.tenantId}`, 60, 3600);
  const okPhone = await rateLimit(`outbound:phone:${t.tenantId}:${t.customerPhone}`, 3, 86400);
  if (!okTenant || !okPhone) {
    await setStatus(t.tenantId, t.appointmentId, { status: "failed" });
    return "limited";
  }
  try {
    const callId = await startOutboundCall(t);
    await setStatus(t.tenantId, t.appointmentId, { status: "calling", callId });
    return "started";
  } catch (err) {
    console.error("hatirlatma aramasi", maskPhone(t.customerPhone), (err as Error).message);
    await setStatus(t.tenantId, t.appointmentId, { status: "failed" });
    return "failed";
  }
}

/** Zamanlayicinin cagirdigi dongu: zamani gelen hatirlatmalari arar. */
export async function runReminderCycle(limit = 20) {
  const rows = await db.execute<{
    appointment_id: string; tenant_id: string; starts_at: string | Date; customer_name: string; customer_phone: string;
    service_name: string; staff_name: string; salon_name: string; timezone: string;
    api_key_enc: string; assistant_id: string; phone_number_id: string;
  }>(sql`select * from reminder_claim(${limit})`);
  const result = { claimed: rows.length, started: 0, failed: 0, limited: 0 };
  for (const r of rows) {
    const outcome = await dial({
      appointmentId: r.appointment_id, tenantId: r.tenant_id, startsAt: new Date(r.starts_at), customerName: r.customer_name,
      customerPhone: r.customer_phone, serviceName: r.service_name, staffName: r.staff_name, salonName: r.salon_name,
      timezone: r.timezone, apiKeyEnc: r.api_key_enc, assistantId: r.assistant_id, phoneNumberId: r.phone_number_id,
    });
    result[outcome === "started" ? "started" : outcome]++;
  }
  return result;
}

export class ReminderError extends Error {}

/** Panelden "simdi hatirlat" ile elle arama. */
export async function remindNow(tenantId: string, userId: string, appointmentId: string) {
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
      .set({ reminderStatus: "calling", reminderAttempts: sql`${appointments.reminderAttempts} + 1`, reminderLastAt: new Date(), reminderCallId: null })
      .where(eq(appointments.id, appointmentId));
    await audit(tx, { tenantId, userId, action: "reminder.manual", entity: "appointment", entityId: appointmentId });
    return { ...row, apiKeyEnc: row.apiKeyEnc, assistantId: row.assistantId, phoneNumberId: row.phoneNumberId };
  });
  const outcome = await dial({ appointmentId, tenantId, ...target });
  if (outcome === "limited") throw new ReminderError("Arama limiti doldu, daha sonra tekrar deneyin");
  if (outcome === "failed") throw new ReminderError("Arama başlatılamadı. Hatırlatma ayarlarını kontrol edin");
}

/** Platformdan gelen arama sonu raporu: hala "calling" ise sonucu kaydet. */
export async function handleCallEnded(tenantId: string, callId: string, endedReason: string) {
  const reason = endedReason.toLowerCase();
  const status: ReminderStatus = /did-not-answer|no-answer|busy|voicemail|not-answer/.test(reason)
    ? "no_answer"
    : /fail|error|invalid|rejected|unavailable/.test(reason)
      ? "failed"
      : "reached";
  await withTenant(tenantId, (tx) =>
    tx.update(appointments)
      .set({ reminderStatus: status })
      .where(and(eq(appointments.reminderCallId, callId), eq(appointments.reminderStatus, "calling"))),
  );
}
