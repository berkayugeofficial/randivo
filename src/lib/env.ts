import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  APP_ORIGIN: z.string().url(),
  VAPID_SUBJECT: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(20),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(20),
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
