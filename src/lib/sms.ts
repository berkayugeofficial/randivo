import "server-only";
import { randomBytes } from "node:crypto";
import { env } from "./env";
import { maskPhone } from "./phone";
import { CallStartError, classifyFetchError, isTransientStatus } from "./reminder-retry";
import { classifyNetgsmCode, toNetgsmNumber } from "./sms-text";

export const smsConfigured = () => {
  const e = env();
  return !!(e.NETGSM_USERNAME && e.NETGSM_PASSWORD && e.NETGSM_HEADER);
};

/** SMS gonderimi mumkun mu (gercek saglayici ya da gelistirme/deneme modu) */
export const smsAvailable = () => smsConfigured() || env().SMS_DRY_RUN === "1" || process.env.NODE_ENV !== "production";

/**
 * Tek SMS gonderir (Netgsm REST v2). Basarida saglayicinin is kimligini dondurur.
 * Hata: CallStartError (transient=true ise sonra tekrar denenebilir).
 * Ayar yoksa: gelistirmede / SMS_DRY_RUN=1 iken sadece loglar.
 */
export async function sendSms(phoneE164: string, text: string): Promise<string> {
  const e = env();
  const no = toNetgsmNumber(phoneE164);
  if (!no) throw new CallStartError("sadece Turkiye cep numaralarina SMS gonderilir", false);

  if (e.SMS_DRY_RUN === "1" || !smsConfigured()) {
    if (e.SMS_DRY_RUN !== "1" && process.env.NODE_ENV === "production") {
      throw new CallStartError("SMS saglayicisi ayarlanmamis (NETGSM_USERNAME / NETGSM_PASSWORD / NETGSM_HEADER)", false);
    }
    const id = "dry_" + randomBytes(6).toString("hex");
    console.info(`[sms/deneme] ${maskPhone(phoneE164)} (${text.length} krk): ${text}`);
    return id;
  }

  let res: Response;
  try {
    res = await fetch("https://api.netgsm.com.tr/sms/rest/v2/send", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${e.NETGSM_USERNAME}:${e.NETGSM_PASSWORD}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        msgheader: e.NETGSM_HEADER,
        encoding: "TR",
        ...(e.NETGSM_IYSFILTER ? { iysfilter: e.NETGSM_IYSFILTER } : {}),
        messages: [{ msg: text, no }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw classifyFetchError(err);
  }
  const body = (await res.json().catch(() => ({}))) as { code?: unknown; jobid?: unknown; description?: unknown };
  const code = typeof body.code === "string" ? body.code : String(body.code ?? "");
  if ((res.status === 200 || res.status === 406) && code) {
    const kind = classifyNetgsmCode(code);
    if (kind === "ok") return typeof body.jobid === "string" ? body.jobid.slice(0, 100) : "ok";
    throw new CallStartError(`Netgsm kod ${code}${typeof body.description === "string" ? `: ${body.description.slice(0, 120)}` : ""}`, kind === "transient");
  }
  throw new CallStartError(`Netgsm HTTP ${res.status}`, isTransientStatus(res.status));
}
