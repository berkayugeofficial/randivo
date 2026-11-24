import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env";

/**
 * Ucuncu taraf API anahtarlari gibi sirlari veritabaninda sifreli tutar.
 * AES-256-GCM: hem gizlilik hem butunluk (degistirilmis veri cozulmez).
 * Bicim: v1.<iv>.<tag>.<sifreli> (base64url)
 */
function key(): Buffer {
  const k = env().APP_ENCRYPTION_KEY;
  if (!k) throw new Error("APP_ENCRYPTION_KEY tanimli degil (npm run setup)");
  return Buffer.from(k, "base64");
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

export function decryptSecret(token: string): string {
  const [v, iv, tag, data] = token.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("gecersiz sifreli veri");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
