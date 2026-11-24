// Musteri randevu baglantisi icin imzali token (saf fonksiyonlar; veritabani ve ortam degiskeni gerektirmez).
// Token = base64url( randevu kimligi (16 bayt) + HMAC-SHA256 ozetinin ilk 12 baytı ) => 38 karakter.
// Saklamaya gerek yok: ayni randevu icin her zaman ayni baglanti uretilir (SMS ve WhatsApp ayni linki kullanir).
import { createHmac, timingSafeEqual } from "node:crypto";

const MAC_BYTES = 12;
export const SIGNED_TOKEN_RE = /^[A-Za-z0-9_-]{38}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mac(secret: Buffer, id: Buffer): Buffer {
  return createHmac("sha256", secret).update("booking-link:v1:").update(id).digest().subarray(0, MAC_BYTES);
}

export function signBookingToken(appointmentId: string, secret: Buffer): string {
  if (!UUID_RE.test(appointmentId)) throw new Error("gecersiz randevu kimligi");
  const id = Buffer.from(appointmentId.replace(/-/g, ""), "hex");
  return Buffer.concat([id, mac(secret, id)]).toString("base64url");
}

/** Gecerliyse randevu kimligini (uuid) dondurur, degilse null. */
export function verifyBookingToken(token: string, secret: Buffer): string | null {
  if (!SIGNED_TOKEN_RE.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length !== 16 + MAC_BYTES) return null;
  const id = raw.subarray(0, 16);
  const expected = mac(secret, id);
  if (!timingSafeEqual(raw.subarray(16), expected)) return null;
  const hex = id.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
