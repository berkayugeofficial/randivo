import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { env, voiceRemindersEnabled } from "@/lib/env";
import { json } from "@/lib/http";
import { logEvent } from "@/lib/logger";
import { recordHeartbeat, runReminderCycle } from "@/lib/reminders";
import { runSmsCycle } from "@/lib/sms-reminders";

export const dynamic = "force-dynamic";

/**
 * Zamanlanmis gorev: 5 dakikada bir cagrilmalidir (Vercel Cron, sunucu cron'u, GitHub Actions
 * ya da yerelde `npm run reminders`). Authorization: Bearer <CRON_SECRET>
 */
async function handle(req: Request) {
  const secret = env().CRON_SECRET;
  if (!secret) return json({ error: "CRON_SECRET tanimli degil" }, 503);
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "unauthorized" }, 401);

  try {
    const sms = await runSmsCycle(50);
    // Yapay zeka aramalari maliyet nedeniyle varsayilan olarak kapali (VOICE_REMINDERS_ENABLED=1 ile acilir)
    const calls = voiceRemindersEnabled() ? await runReminderCycle(20) : "devre_disi";
    const result = { sms, calls };
    await recordHeartbeat(true, result);
    await db.execute(sql`select housekeeping()`).catch((err) => console.error("housekeeping", (err as Error).message));
    return json({ ok: true, ...result });
  } catch (err) {
    const message = (err as Error).message ?? "bilinmeyen hata";
    void logEvent({ code: "cron.failed", source: "zamanlayici", message });
    await recordHeartbeat(false, {}, message);
    return json({ ok: false, error: "cycle_failed" }, 500);
  }
}

export const GET = handle;
export const POST = handle;
