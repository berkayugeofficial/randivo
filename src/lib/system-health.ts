import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { env } from "./env";
import { schedulerHealth } from "./reminders";
import { smsConfigured } from "./sms";
import { legalConfigured } from "./legal";
import { turnstileEnabled } from "./turnstile";

/** Yonetici paneli: sistem bilesenlerinin durumu. Her kontrol tek tek; biri cokse digerleri gosterilir. */
export type CheckLevel = "ok" | "warn" | "bad" | "off";
export type Check = { key: string; label: string; level: CheckLevel; value: string; hint?: string };

const isProd = process.env.NODE_ENV === "production";

export async function systemChecks(): Promise<Check[]> {
  const e = env();
  const checks: Check[] = [];

  // Veritabani
  try {
    const t0 = performance.now();
    await db.execute(sql`select 1`);
    const ms = Math.round(performance.now() - t0);
    checks.push({ key: "db", label: "Veritabanı", level: ms > 500 ? "warn" : "ok", value: `${ms} ms`, hint: ms > 500 ? "Yanıt yavaş; sunucu yükünü kontrol edin." : undefined });
  } catch {
    checks.push({ key: "db", label: "Veritabanı", level: "bad", value: "Ulaşılamıyor", hint: "Veritabanı sunucusu çalışıyor mu ve DATABASE_URL doğru mu kontrol edin." });
  }

  // Zamanlayici (hatirlatmalar)
  try {
    const h = await schedulerHealth();
    const last = h.lastOkAt ? relative(h.lastOkAt) : "hiç çalışmadı";
    if (!e.CRON_SECRET) {
      checks.push({ key: "cron", label: "Zamanlayıcı", level: "bad", value: "Ayarlanmamış", hint: "CRON_SECRET tanımlayın ve 5 dakikada bir /api/cron/reminders çağıran bir zamanlayıcı kurun." });
    } else if (h.stale) {
      checks.push({
        key: "cron", label: "Zamanlayıcı", level: h.reminderTenants > 0 ? "bad" : "warn", value: `Son başarılı: ${last}`,
        hint: "Zamanlayıcı (cron) 15 dakikadır çalışmıyor; hatırlatmalar gitmez. Cron servisini kontrol edin.",
      });
    } else {
      checks.push({ key: "cron", label: "Zamanlayıcı", level: h.lastError ? "warn" : "ok", value: `Son başarılı: ${last}`, hint: h.lastError ? `Son turda hata: ${h.lastError.slice(0, 120)}` : undefined });
    }
  } catch {
    checks.push({ key: "cron", label: "Zamanlayıcı", level: "bad", value: "Okunamadı" });
  }

  // SMS
  if (smsConfigured()) checks.push({ key: "sms", label: "SMS (Netgsm)", level: e.SMS_DRY_RUN === "1" ? "warn" : "ok", value: e.SMS_DRY_RUN === "1" ? "Deneme modu" : `Başlık: ${e.NETGSM_HEADER}`, hint: e.SMS_DRY_RUN === "1" ? "SMS_DRY_RUN=1: SMS'ler gerçekten gönderilmiyor." : undefined });
  else checks.push({ key: "sms", label: "SMS (Netgsm)", level: isProd ? "bad" : "off", value: isProd ? "Ayarlanmamış" : "Geliştirme: konsola yazılıyor", hint: "NETGSM_USERNAME, NETGSM_PASSWORD ve NETGSM_HEADER tanımlayın." });

  // E-posta
  if (e.RESEND_API_KEY && e.MAIL_FROM) checks.push({ key: "mail", label: "E-posta (Resend)", level: "ok", value: "Ayarlı" });
  else checks.push({ key: "mail", label: "E-posta (Resend)", level: isProd ? "bad" : "off", value: isProd ? "Ayarlanmamış" : "Geliştirme: konsola yazılıyor", hint: "RESEND_API_KEY ve MAIL_FROM tanımlayın; yoksa şifre sıfırlama e-postaları gitmez." });

  // Yedekleme (npm run db:backup her gun calismali)
  try {
    const [b] = await db.execute<{ last_ok_at: string | Date | null; last_error: string | null; last_run_at: string | Date | null }>(
      sql`select * from job_heartbeat_get(${"backup"})`,
    );
    const ok = b?.last_ok_at ? new Date(b.last_ok_at) : null;
    const stale = !ok || Date.now() - ok.getTime() > 26 * 3600_000;
    const failed = !!b?.last_error && (!ok || new Date(b.last_run_at!) > ok);
    checks.push({
      key: "backup", label: "Yedekleme",
      level: failed ? "bad" : stale ? (isProd ? "bad" : "off") : "ok",
      value: ok ? `Son yedek: ${relative(ok)}` : "Hiç yedek alınmadı",
      hint: failed ? `Son deneme başarısız: ${b!.last_error}` : stale ? "Sunucuda her gün 'npm run db:backup' çalışacak bir zamanlayıcı kurun." : undefined,
    });
  } catch {
    checks.push({ key: "backup", label: "Yedekleme", level: "bad", value: "Okunamadı" });
  }

  // Bot korumasi
  checks.push(
    turnstileEnabled()
      ? { key: "bot", label: "Bot koruması", level: "ok", value: "Cloudflare Turnstile açık" }
      : { key: "bot", label: "Bot koruması", level: isProd ? "bad" : "off", value: isProd ? "Kapalı" : "Geliştirme: kapalı", hint: "Cloudflare Turnstile anahtarlarını (NEXT_PUBLIC_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY) girin; yoksa botlar sahte randevu doldurabilir." },
  );

  // Yasal bilgiler (KVKK metinlerinde sirket bilgisi)
  if (!legalConfigured()) {
    checks.push({ key: "legal", label: "Yasal bilgiler", level: isProd ? "bad" : "off", value: "Şirket bilgileri girilmedi", hint: "LEGAL_COMPANY_NAME, LEGAL_ADDRESS ve LEGAL_EMAIL girin; aydınlatma metninde yer tutucu görünüyor." });
  }

  // Uygulama adresi: sadece yanlissa gosterilir (musteri linkleri ve girisler bozulur)
  if (isProd && !e.APP_ORIGIN.startsWith("https://")) {
    checks.push({ key: "origin", label: "Uygulama adresi", level: "bad", value: e.APP_ORIGIN, hint: "APP_ORIGIN https:// ile başlamalı." });
  }

  return checks;
}

export function relative(d: Date, now = new Date()): string {
  const s = Math.round((now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "az önce";
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86_400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86_400)} gün önce`;
}
