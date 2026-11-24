import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { sha256 } from "./auth";
import { env } from "./env";
import { sendMail, verifyEmailMail } from "./mail";

export const VERIFY_TTL_HOURS = 24;
export const VERIFY_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Kullaniciya e-posta dogrulama baglantisi gonderir (yanittan sonra). Zaten dogrulanmissa bir sey yapmaz.
 * Baglanti her zaman kullanicinin kayitli adresine gider.
 */
export async function sendEmailVerification(userId: string): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  const rows = await db.execute<{ email: string; name: string }>(
    sql`select * from auth_create_email_verification(${userId}::uuid, ${sha256(token)}, ${VERIFY_TTL_HOURS * 60})`,
  );
  const u = rows[0];
  if (!u) return false;
  const link = `${env().APP_ORIGIN}/eposta-dogrula/${token}`;
  after(() => sendMail(verifyEmailMail({ to: u.email, name: u.name, link, hours: VERIFY_TTL_HOURS })));
  return true;
}

/** Baglantiyi kullanir; gecerliyse true */
export async function consumeEmailVerification(token: string): Promise<boolean> {
  if (!VERIFY_TOKEN_RE.test(token)) return false;
  const rows = await db.execute<{ user_id: string }>(sql`select * from auth_consume_email_verification(${sha256(token)})`);
  return !!rows[0];
}
