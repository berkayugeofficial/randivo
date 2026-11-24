import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { bookingLink } from "./booking-link";
import { maskPhone } from "./phone";
import { classifyFetchError } from "./reminder-retry";
import { sendSms } from "./sms";
import { smsErrorCode } from "./error-catalog";
import { logEvent } from "./logger";
import { relativeDayText, smsBackoffMin, smsReminderText } from "./sms-text";
import { addDays, formatDayLong, formatTime, localDay, todayIn, zonedToUtc } from "./time";

/** "26 Kasım" (gun adi olmadan; SMS'i kisa tutmak icin) */
const formatDayShort = (day: string, tz: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: tz, day: "numeric", month: "long" }).format(zonedToUtc(day, 12 * 60, tz));

/**
 * Otomatik SMS hatirlatma dongusu (zamanlayici her 5 dakikada cagirir).
 * Kurallar sms_claim() SQL fonksiyonunda: salon SMS'i acmis, ayarlanan sure kalmis, arama saatleri icinde,
 * berber WhatsApp'tan zaten gondermemis, musteri onaylamamis, aylik kota dolmamis.
 * Gecici hatada 5/15/45 dk sonra tekrar dener (en fazla 4 deneme); kalici hatada denemez.
 */
export type SmsCycleResult = { stuck: number; claimed: number; sent: number; retry: number; failed: number };

const MAX_ATTEMPTS = 4;

/** Hatirlatma SMS metni (zamanlayici ve panel onizlemesi ayni metni kullanir) */
export function reminderSmsFor(p: { appointmentId: string; customerName: string; salonName: string; startsAt: Date; timezone: string }) {
  const tz = p.timezone;
  const day = localDay(p.startsAt, tz);
  const today = todayIn(tz);
  const tomorrow = addDays(today, 1);
  const dayText = relativeDayText({ day, today, tomorrow, long: formatDayLong(day, tz) });
  const dayShort = relativeDayText({ day, today, tomorrow, long: formatDayShort(day, tz) });
  return smsReminderText({
    name: p.customerName, salon: p.salonName, dayText, dayShort, time: formatTime(p.startsAt, tz), link: bookingLink(p.appointmentId),
  });
}

export async function runSmsCycle(limit = 50): Promise<SmsCycleResult> {
  const [stuck] = await db.execute<{ n: number }>(sql`select sms_sweep_stuck() as n`);
  const rows = await db.execute<{
    appointment_id: string; tenant_id: string; starts_at: string | Date; customer_name: string; customer_phone: string;
    service_name: string; salon_name: string; timezone: string; attempts: number;
  }>(sql`select * from sms_claim(${limit})`);
  const result: SmsCycleResult = { stuck: stuck?.n ?? 0, claimed: rows.length, sent: 0, retry: 0, failed: 0 };

  for (const r of rows) {
    const a = appointments;
    try {
      const text = reminderSmsFor({
        appointmentId: r.appointment_id, customerName: r.customer_name, salonName: r.salon_name,
        startsAt: new Date(r.starts_at), timezone: r.timezone,
      });
      await sendSms(r.customer_phone, text);
      await withTenant(r.tenant_id, (tx) => tx.update(a).set({ smsStatus: "sent" }).where(eq(a.id, r.appointment_id)));
      result.sent++;
    } catch (err) {
      const e = classifyFetchError(err);
      const retry = e.transient && r.attempts < MAX_ATTEMPTS;
      console.error("hatirlatma sms", maskPhone(r.customer_phone), retry ? "tekrar denenecek" : "basarisiz", e.message);
      // Sadece isi bozan durum kaydedilir: tekrar denenecekse (gecici) ya da tek musterinin numarasi hataliysa kayit yok.
      // Ayar/saglayici kaynakli hatalar tum salonlari etkiler: salona baglanmadan tek kayit.
      const code = retry ? null : smsErrorCode(e.message);
      if (code) {
        const perSalon = code === "sms.iys" || code === "sms.text" || code === "sms.unknown";
        void logEvent({ code, source: "sms-hatirlatma", tenantId: perSalon ? r.tenant_id : null, message: e.message, detail: { deneme: r.attempts } });
      }
      await withTenant(r.tenant_id, (tx) =>
        tx.update(a)
          .set({
            smsStatus: "failed",
            smsNextAt: retry ? sql`now() + make_interval(mins => ${smsBackoffMin(r.attempts)})` : sql`'infinity'::timestamptz`,
          })
          .where(eq(a.id, r.appointment_id)),
      );
      result[retry ? "retry" : "failed"]++;
    }
  }
  return result;
}
