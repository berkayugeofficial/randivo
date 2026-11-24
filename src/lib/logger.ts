import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { catalogEntry, scrubMessage, type ErrorCode } from "./error-catalog";

/**
 * Kritik noktalardaki hatalari yonetici paneline (Hatalar) kaydeder.
 *  - Ayni hata (kod + kaynak + salon) tek satirda toplanir; sayac artar.
 *  - Ayni hata 10 sn icinde tekrar ederse veritabanina tek yazim yapilir (hata firtinasinda DB'yi bogmaz).
 *  - Mesajdaki e-posta, telefon ve anahtar benzeri dizeler temizlenir.
 *  - Asla hata firlatmaz ve cagiranin isini bekletmez.
 *  - Ilk kez gorulen KRITIK hata icin yoneticilere e-posta gider.
 */
export type LogInput = {
  code: ErrorCode;
  /** Hatanin ciktigi yer, or. "sms-reminders", "cron", "panel" */
  source: string;
  error?: unknown;
  message?: string;
  tenantId?: string | null;
  /** Kisisel veri icermeyen kisa ayrintilar (durum kodu, sayfa yolu...) */
  detail?: Record<string, string | number | boolean | null | undefined>;
};

const THROTTLE_MS = 10_000;
type Slot = { at: number; pending: number };
const g = globalThis as unknown as { __logThrottle?: Map<string, Slot> };
const throttle = (g.__logThrottle ??= new Map<string, Slot>());

export function logEvent(e: LogInput): Promise<void> {
  const entry = catalogEntry(e.code);
  const message = scrubMessage(e.message ?? e.error ?? entry.title);
  console.error(`[${entry.level}] ${e.code} (${e.source})${e.tenantId ? ` salon=${e.tenantId}` : ""}: ${message}`);

  const key = `${e.code}|${e.source}|${e.tenantId ?? ""}`;
  const now = Date.now();
  const slot = throttle.get(key);
  if (slot && now - slot.at < THROTTLE_MS) {
    slot.pending++;
    return Promise.resolve();
  }
  const count = 1 + (slot?.pending ?? 0);
  throttle.set(key, { at: now, pending: 0 });
  if (throttle.size > 2000) throttle.clear();

  const detail: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(e.detail ?? {})) {
    if (v === undefined) continue;
    detail[k.slice(0, 40)] = typeof v === "string" ? scrubMessage(v, 200) : v;
  }

  return (async () => {
    try {
      const rows = await db.execute<{ id: string; is_new: boolean }>(
        sql`select * from system_log_record(${entry.level}, ${e.code}, ${e.source.slice(0, 64)}, ${message},
          ${JSON.stringify(detail)}::jsonb, ${e.tenantId ?? null}::uuid, ${count})`,
      );
      // E-posta hatalarinda e-posta ile haber vermeye calisma (dongu olur)
      if (entry.level === "critical" && rows[0]?.is_new && !e.code.startsWith("mail.")) {
        const { notifyAdminsCritical } = await import("./admin-notify");
        await notifyAdminsCritical({ code: e.code, title: entry.title, message });
      }
    } catch (err) {
      console.error("hata kaydi yazilamadi", (err as Error).message);
    }
  })();
}
