import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { hashPassword, sha256, verifyPassword } from "./auth";

/**
 * Yazilim yoneticisi (platform) girisi. Salon kullanicilarindan tamamen ayri hesap, oturum ve cerez.
 *  - Oturum 12 saat; cerez httpOnly + SameSite=Strict (+ uretimde __Host- oneki)
 *  - 5 hatali denemede 15 dk kilit (SQL'de), ayrica IP/e-posta basina hiz siniri (aksiyonda)
 *  - Yonetici hesabi sadece sunucuda komutla acilir: npm run admin:create
 */
const isProd = process.env.NODE_ENV === "production";
export const ADMIN_COOKIE = isProd ? "__Host-aid" : "aid";
const SESSION_HOURS = 12;

export type Admin = { sessionId: string; adminId: string; email: string; name: string };

let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString("hex")));

export async function checkAdminCredentials(email: string, password: string): Promise<{ ok: boolean; adminId?: string; reason?: "invalid" | "locked" }> {
  const rows = await db.execute<{ id: string; password_hash: string; locked_until: string | Date | null }>(
    sql`select * from admin_find(${email})`,
  );
  const a = rows[0];
  if (!a) {
    await verifyPassword(await getDummyHash(), password); // ayni surede yanit
    return { ok: false, reason: "invalid" };
  }
  if (a.locked_until && new Date(a.locked_until) > new Date()) return { ok: false, reason: "locked" };
  const ok = await verifyPassword(a.password_hash, password);
  return ok ? { ok: true, adminId: a.id } : { ok: false, adminId: a.id, reason: "invalid" };
}

export async function recordAdminLogin(adminId: string, ok: boolean, ip: string) {
  await db.execute(sql`select admin_record_login(${adminId}::uuid, ${ok}, ${ip})`);
}

export async function createAdminSession(adminId: string, meta: { ip: string; userAgent: string }) {
  const token = randomBytes(32).toString("base64url");
  await db.execute(sql`select admin_session_create(${adminId}::uuid, ${sha256(token)}, ${SESSION_HOURS}, ${meta.ip}, ${meta.userAgent})`);
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true, secure: isProd, sameSite: "strict", path: "/", maxAge: SESSION_HOURS * 3600,
  });
}

export const getAdmin = cache(async (): Promise<Admin | null> => {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await db.execute<{ session_id: string; admin_id: string; email: string; name: string }>(
    sql`select * from admin_session_find(${sha256(token)})`,
  );
  const r = rows[0];
  return r ? { sessionId: r.session_id, adminId: r.admin_id, email: r.email, name: r.name } : null;
});

export async function requireAdmin(): Promise<Admin> {
  const a = await getAdmin();
  if (!a) redirect("/yonetici/giris");
  return a;
}

export async function destroyAdminSession() {
  const a = await getAdmin();
  if (a) await db.execute(sql`select admin_session_delete(${a.sessionId}::uuid)`);
  (await cookies()).delete(ADMIN_COOKIE);
}
