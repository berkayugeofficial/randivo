// Hatirlatma aramasi yeniden deneme kurallari (saf fonksiyonlar; veritabanindan bagimsiz -> kolay test edilir).

/** Arama baslatma hatasi. transient=true ise ayni arama bir sure sonra tekrar denenebilir. */
export class CallStartError extends Error {
  constructor(message: string, public transient: boolean) {
    super(message);
  }
}

/**
 * HTTP durumuna gore hatanin gecici olup olmadigi.
 * 408/425/429 ve 5xx: platform tarafinda gecici sorun. Diger 4xx: istek/ayar hatali, tekrar denemek bosuna.
 */
export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/** fetch'in kendisi patladiysa (ag hatasi, zaman asimi) gecicidir. */
export function classifyFetchError(err: unknown): CallStartError {
  if (err instanceof CallStartError) return err;
  const name = (err as { name?: unknown })?.name;
  const msg = (err as Error)?.message ?? String(err);
  const transient = name === "TimeoutError" || name === "AbortError" || name === "TypeError" || /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket/i.test(msg);
  return new CallStartError(msg.slice(0, 200), transient);
}

export const MAX_TRANSIENT_ERRORS = 5;

/** n. gecici hatadan sonra beklenecek sure (dk): 5, 10, 20, 40, 60 */
export function transientBackoffMin(errorsSoFar: number): number {
  return Math.min(5 * 2 ** Math.max(errorsSoFar - 1, 0), 60);
}

/** Musteri acmadiysa (no_answer) sonraki gercek arama icin beklenecek sure (dk) */
export function noAnswerBackoffMin(attempts: number): number {
  return attempts <= 1 ? 45 : 90;
}

/** Platformun arama sonu nedeni -> hatirlatma durumu */
export function statusFromEndedReason(endedReason: string): "no_answer" | "failed" | "reached" {
  const reason = endedReason.toLowerCase();
  if (/did-not-answer|no-answer|busy|voicemail|not-answer/.test(reason)) return "no_answer";
  if (/fail|error|invalid|rejected|unavailable/.test(reason)) return "failed";
  return "reached";
}
