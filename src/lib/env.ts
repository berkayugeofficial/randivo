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
});

let cached: z.infer<typeof schema> | undefined;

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
