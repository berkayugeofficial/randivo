import { json } from "@/lib/http";
import { schedulerHealth } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/**
 * Izleme (uptime) servisleri icin saglik kontrolu. Kisisel veri dondurmez.
 *  200: veritabani ayakta ve (hatirlatmasi acik salon yoksa ya da) zamanlayici son 15 dk icinde calisti
 *  503: veritabanina ulasilamiyor ya da zamanlayici durmus
 */
export async function GET() {
  try {
    const h = await schedulerHealth();
    const schedulerDown = h.reminderTenants > 0 && h.stale;
    return json(
      {
        ok: !schedulerDown,
        db: "ok",
        // Salon sayisi gibi is verisi disariya verilmez
        reminders: {
          lastOkAt: h.lastOkAt?.toISOString() ?? null,
          lastRunFailed: !!h.lastError,
          stale: h.stale,
        },
      },
      schedulerDown ? 503 : 200,
    );
  } catch {
    return json({ ok: false, db: "down" }, 503);
  }
}
