import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  APP_ORIGIN: z.string().url(),
  VAPID_SUBJECT: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(20),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(20),
  // Hatirlatma aramalari icin (istege bagli; yoksa ozellik kapali kalir)
  CRON_SECRET: z.string().min(32).optional(),
  APP_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, "base64").length === 32, "32 bayt base64 olmali").optional(),
  // "1" ise giden aramalar gercekten yapilmaz, sadece loglanir (gelistirme/test)
  VOICE_OUTBOUND_DRY_RUN: z.enum(["0", "1"]).optional(),
  VAPI_API_BASE: z.string().url().default("https://api.vapi.ai"),
  // Yapay zeka hatirlatma aramalari (maliyetli). "1" olmadikca kapali: kod ve ayarlar durur, arama yapilmaz.
  VOICE_REMINDERS_ENABLED: z.enum(["0", "1"]).optional(),
  // SMS hatirlatma (Netgsm). Yoksa gelistirmede SMS'ler konsola yazilir, uretimde gonderilmez.
  NETGSM_USERNAME: z.string().min(3).optional(),
  NETGSM_PASSWORD: z.string().min(3).optional(),
  NETGSM_HEADER: z.string().min(2).max(11).optional(), // onayli gonderici adi (baslik)
  NETGSM_IYSFILTER: z.string().max(10).optional(), // Netgsm'in IYS filtresi; bilgilendirme mesajlari icin genelde bos birakilir
  // "1" ise SMS'ler gercekten gonderilmez, sadece loglanir (gelistirme/test)
  SMS_DRY_RUN: z.enum(["0", "1"]).optional(),
  // Musteri randevu baglantilari (/r/...) icin imza anahtari. Yoksa APP_ENCRYPTION_KEY kullanilir.
  LINK_SECRET: z.string().min(32).optional(),
  // E-posta (sifre sifirlama). Yoksa gelistirmede e-postalar konsola yazilir.
  RESEND_API_KEY: z.string().min(10).optional(),
  MAIL_FROM: z.string().min(3).optional(), // or. "Berber Randevu <no-reply@alanadiniz.com>"
  // Istemci IP'sinin okunacagi guvenilir baslik (or. Cloudflare: cf-connecting-ip). Bkz. src/lib/client-ip.ts
  CLIENT_IP_HEADER: z.string().regex(/^[a-z0-9-]{1,64}$/i).optional(),
  // Yonetici paneline sadece bu IP'lerden girilebilir (virgulle; IPv4 CIDR olabilir). Bossa kisit yok.
  ADMIN_ALLOWED_IPS: z.string().max(1000).optional(),
  // Bot korumasi (Cloudflare Turnstile). Ikisi birlikte verilmeli; yoksa kontrol kapali.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().max(200).optional(),
  TURNSTILE_SECRET_KEY: z.string().max(200).optional(),
});

let cached: z.infer<typeof schema> | undefined;

/** Yapay zeka hatirlatma aramalari acik mi (sunucu ayari). Varsayilan: kapali. */
export const voiceRemindersEnabled = () => env().VOICE_REMINDERS_ENABLED === "1";

/** Ortam degiskenlerini ilk kullanimda dogrular; eksikse acik hata verir. */
export function env() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Ortam degiskenleri eksik/hatali: ${missing}. 'npm run setup' calistirin.`);
    }
    cached = parsed.data;
  }
  return cached;
}
