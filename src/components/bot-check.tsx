import { headers } from "next/headers";
import { TurnstileWidget } from "./turnstile-widget";

/** Formun icine konur. Turnstile anahtari yoksa hicbir sey gostermez. */
export async function BotCheck() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!siteKey) return null;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <TurnstileWidget siteKey={siteKey} nonce={nonce} />;
}
