import "server-only";
import { env } from "./env";

export function json(data: unknown, status = 200, extra?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

/** Cerezle kimlik dogrulayan API'ler icin CSRF korumasi: istek kendi sitemizden gelmeli. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  const allowed = new URL(env().APP_ORIGIN).origin;
  const host = req.headers.get("host");
  return origin === allowed || (!!host && origin === `${new URL(origin).protocol}//${host}`);
}

/** Govdeyi boyut siniriyla okur (buyuk govdeyle kaynak tuketme saldirilarina karsi) */
export async function readJson(req: Request, maxBytes = 32_000): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new Error("too_large");
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text);
}
