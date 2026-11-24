import "server-only";
import { logEvent } from "./logger";

/**
 * Bot korumasi: Cloudflare Turnstile ("robot degilim" kutusu, cogu kullaniciya gorunmez).
 * Ucretsiz. Anahtarlar: NEXT_PUBLIC_TURNSTILE_SITE_KEY + TURNSTILE_SECRET_KEY.
 * Anahtar yoksa kontrol kapalidir (gelistirme); uretimde yonetici panelinde uyari cikar.
 * Cloudflare'a ulasilamazsa form engellenmez (randevu kaybolmasin), hata kaydedilir; IP/numara limitleri yine gecerli.
 */
export const turnstileEnabled = () => !!(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
export const TURNSTILE_FIELD = "cf-turnstile-response";

export async function verifyHuman(fd: FormData, ip: string): Promise<boolean> {
  if (!turnstileEnabled()) return true;
  const token = fd.get(TURNSTILE_FIELD);
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body, signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data.success && data["error-codes"]?.some((c) => c.startsWith("invalid-input-secret") || c === "missing-input-secret")) {
      void logEvent({ code: "turnstile.config", source: "bot-korumasi", message: `Turnstile: ${data["error-codes"].join(", ")}` });
      return true; // ayar hatasi: kullaniciyi cezalandirma
    }
    return data.success === true;
  } catch (err) {
    void logEvent({ code: "turnstile.unreachable", source: "bot-korumasi", error: err });
    return true;
  }
}
