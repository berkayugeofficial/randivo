import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { sha256 } from "./auth";
import { env } from "./env";

/**
 * Salon davetleri: yonetici panelinden uretilen tek kullanimlik kayit linki (/kayit/<jeton>).
 * Veritabaninda sadece jetonun ozeti tutulur; link bir daha gosterilemez (kaybolursa yenisi uretilir).
 */
export const INVITE_RE = /^[A-Za-z0-9_-]{43}$/;
export const INVITE_DEFAULT_DAYS = 7;

export async function createInvite(adminId: string, note: string, days = INVITE_DEFAULT_DAYS) {
  const token = randomBytes(32).toString("base64url");
  const [r] = await db.execute<{ id: string; expires_at: string | Date }>(
    sql`select * from platform_invite_create(${adminId}::uuid, ${sha256(token)}, ${note}, ${days * 24})`,
  );
  return { id: r!.id, link: `${env().APP_ORIGIN}/kayit/${token}`, expiresAt: new Date(r!.expires_at) };
}

export async function checkInvite(token: string) {
  if (!INVITE_RE.test(token)) return null;
  const [r] = await db.execute<{ id: string; note: string | null; expires_at: string | Date }>(
    sql`select * from invite_check(${sha256(token)})`,
  );
  return r ? { id: r.id, note: r.note, expiresAt: new Date(r.expires_at) } : null;
}
