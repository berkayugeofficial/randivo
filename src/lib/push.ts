import "server-only";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";
import { eq, inArray } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import { env } from "./env";
import { isAllowedPushEndpoint } from "./push-endpoint";

let configured = false;
function configure() {
  if (configured) return;
  const e = env();
  setVapidDetails(e.VAPID_SUBJECT, e.NEXT_PUBLIC_VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY);
  configured = true;
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

/** Salonun tum kayitli cihazlarina bildirim gonderir; gecersiz abonelikleri temizler. Hata firlatmaz. */
export async function notifyTenant(tenantId: string, payload: PushPayload) {
  try {
    configure();
    const subs = await withTenant(tenantId, (tx) =>
      tx.select().from(pushSubscriptions).where(eq(pushSubscriptions.tenantId, tenantId)),
    );
    const dead: string[] = [];
    await Promise.all(
      subs.map(async (s) => {
        // Eski/kotu niyetli kayit: bilinen push servisi degilse istek atma, sil
        if (!isAllowedPushEndpoint(s.endpoint)) { dead.push(s.id); return; }
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(payload),
            { TTL: 3600, urgency: "high" },
          );
        } catch (err) {
          if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) dead.push(s.id);
          else console.error("push gonderilemedi", (err as Error).message); // tek bildirim: sistemi bozmaz, kaydedilmez
        }
      }),
    );
    if (dead.length) {
      await withTenant(tenantId, (tx) => tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, dead)));
    }
  } catch (err) {
    console.error("push hatasi", (err as Error).message);
  }
}
