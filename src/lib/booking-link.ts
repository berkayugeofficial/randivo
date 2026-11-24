import "server-only";
import { createHmac } from "node:crypto";
import { env } from "./env";
import { signBookingToken, verifyBookingToken } from "./booking-link-core";

/** Imza anahtari: LINK_SECRET, yoksa APP_ENCRYPTION_KEY'den turetilir (ayni anahtar iki amaca dogrudan kullanilmaz). */
function secret(): Buffer {
  const e = env();
  if (e.LINK_SECRET) return Buffer.from(e.LINK_SECRET, "utf8");
  if (e.APP_ENCRYPTION_KEY) return createHmac("sha256", Buffer.from(e.APP_ENCRYPTION_KEY, "base64")).update("booking-link-secret").digest();
  throw new Error("LINK_SECRET tanimli degil (npm run setup)");
}

export const bookingToken = (appointmentId: string) => signBookingToken(appointmentId, secret());
export const appointmentIdFromToken = (token: string) => verifyBookingToken(token, secret());

/** Musteriye gonderilen kisa baglanti: randevuyu gorme, onaylama ve iptal */
export const bookingLink = (appointmentId: string) => `${env().APP_ORIGIN}/r/${bookingToken(appointmentId)}`;
