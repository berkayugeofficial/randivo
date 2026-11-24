import "server-only";
import { headers } from "next/headers";

/**
 * Istemci IP'si. Uretimde guvenilir bir ters proxy (Vercel, Cloudflare, nginx) arkasinda calistirin;
 * aksi halde x-forwarded-for istemci tarafindan sahte gonderilebilir.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (xff || h.get("x-real-ip") || "unknown").slice(0, 64);
}

export async function userAgent(): Promise<string> {
  const h = await headers();
  return (h.get("user-agent") ?? "").slice(0, 300);
}
