/**
 * Istemci IP'si (rate limit icin; saf fonksiyon). X-Forwarded-For'un ILK degeri istemcinin kendisi
 * tarafindan yazilabildigi icin ona guvenilmez:
 *  1) CLIENT_IP_HEADER tanimliysa sadece o baslik (or. Cloudflare: cf-connecting-ip, Vercel/nginx: x-real-ip)
 *  2) yoksa x-real-ip (nginx / Vercel tarafindan yazilir)
 *  3) yoksa X-Forwarded-For'un SON degeri (en yakin ters proxy'nin gordugu adres)
 * Uretimde mutlaka bir ters proxy arkasinda calistirin.
 */
export function ipFromHeaders(h: Headers, configured = process.env.CLIENT_IP_HEADER): string {
  const pick = (v: string | null | undefined) => (v ?? "").trim().slice(0, 64);
  const name = configured?.trim().toLowerCase();
  if (name) return pick(h.get(name)) || "unknown";
  const real = pick(h.get("x-real-ip"));
  if (real) return real;
  const xff = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return pick(xff?.[xff.length - 1]) || "unknown";
}
