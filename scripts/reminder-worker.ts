// Yerel/sunucu icin basit zamanlayici: hatirlatma gorevini 5 dakikada bir tetikler.
// Kullanim: npm run reminders   (uygulama calisiyor olmali)
// Uretimde bunun yerine Vercel Cron / sistem cron'u ile /api/cron/reminders adresini cagirin.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const origin = process.env.REMINDER_TARGET ?? process.env.APP_ORIGIN ?? "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) throw new Error("CRON_SECRET yok (npm run setup)");
const everyMs = Number(process.env.REMINDER_INTERVAL_MS ?? 5 * 60_000);

async function tick() {
  try {
    const res = await fetch(`${origin}/api/cron/reminders`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    console.log(new Date().toLocaleTimeString("tr-TR"), res.status, await res.text());
  } catch (err) {
    console.error(new Date().toLocaleTimeString("tr-TR"), "istek basarisiz:", (err as Error).message);
  }
}

console.log(`Hatirlatma zamanlayicisi: ${origin} her ${everyMs / 60000} dakikada bir`);
await tick();
setInterval(tick, everyMs);
