import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { env } from "@/lib/env";
import { json } from "@/lib/http";
import { runReminderCycle } from "@/lib/reminders";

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

  const result = await runReminderCycle(20);
  await db.execute(sql`select housekeeping()`).catch(() => {});
  return json({ ok: true, ...result });
}

export const GET = handle;
export const POST = handle;
