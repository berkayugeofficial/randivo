import "server-only";
import { headers } from "next/headers";
import { ipFromHeaders } from "./client-ip";

export { ipFromHeaders };

/** Istemci IP'si; hangi basliga guvenildigi icin bkz. client-ip.ts */
export async function clientIp(): Promise<string> {
  return ipFromHeaders(await headers());
}

export async function userAgent(): Promise<string> {
  const h = await headers();
  return (h.get("user-agent") ?? "").slice(0, 300);
}
