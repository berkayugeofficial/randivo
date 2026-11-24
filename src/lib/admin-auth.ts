import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { hashPassword, sha256, verifyPassword } from "./auth";
import { env } from "./env";
import { ipAllowed, parseAllowList } from "./ip-allow";
import { clientIp } from "./request";

/**
 * Yazilim yoneticisi (platform) girisi. Salon kullanicilarindan tamamen ayri hesap, oturum ve cerez.
 *  1) Sifre dogru -> "yarim" oturum (10 dk; sadece iki adimli kod ekrani acilir)
 *  2) Authenticator kodu (ya da yedek kod) dogru -> yeni jetonla tam oturum
 *  - Tam oturum 30 dk hareketsizlikte, en gec 8 saatte kapanir
 *  - 5 hatali denemede 15 dk kilit (SQL), IP/e-posta basina hiz siniri, istege bagli IP kisiti
 *  - Yonetici hesabi sadece sunucuda komutla acilir: npm run admin:create
 */
const isProd = process.env.NODE_ENV === "production";
export const ADMIN_COOKIE = isProd ? "__Host-aid" : "aid";
const PARTIAL_MINUTES = 10;
const FULL_MINUTES = 8 * 60;
export const IDLE_MINUTES = 30;

export type AdminSession = { sessionId: string; adminId: string; email: string; name: string; mfaOk: boolean; totpEnabled: boolean };
export type Admin = AdminSession & { mfaOk: true };

let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString("hex")));

export async function adminIpAllowed() {
  return ipAllowed(await clientIp(), parseAllowList(env().ADMIN_ALLOWED_IPS));
}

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

async function setCookie(token: string) {
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true, secure: isProd, sameSite: "strict", path: "/", maxAge: FULL_MINUTES * 60,
  });
}

/** Sifre dogrulandiktan sonra: sadece kod ekranina erisen kisa omurlu oturum */
export async function createPartialAdminSession(adminId: string, meta: { ip: string; userAgent: string }) {
  const token = randomBytes(32).toString("base64url");
  await db.execute(sql`select admin_session_create(${adminId}::uuid, ${sha256(token)}, ${PARTIAL_MINUTES}, ${meta.ip}, ${meta.userAgent}, ${false})`);
  await setCookie(token);
}

/** Kod dogrulandiktan sonra: jeton yenilenir, tam oturum */
export async function upgradeAdminSession(sessionId: string) {
  const token = randomBytes(32).toString("base64url");
  await db.execute(sql`select admin_session_upgrade(${sessionId}::uuid, ${sha256(token)}, ${FULL_MINUTES})`);
  await setCookie(token);
}

export const getAdminSession = cache(async (): Promise<AdminSession | null> => {
  if (!(await adminIpAllowed())) return null;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await db.execute<{ session_id: string; admin_id: string; email: string; name: string; mfa_ok: boolean; totp_enabled: boolean }>(
    sql`select * from admin_session_find(${sha256(token)}, ${IDLE_MINUTES})`,
  );
  const r = rows[0];
  return r ? { sessionId: r.session_id, adminId: r.admin_id, email: r.email, name: r.name, mfaOk: r.mfa_ok, totpEnabled: r.totp_enabled } : null;
});

/** Tam (iki adimli dogrulanmis) yonetici; degilse null */
export async function getAdmin(): Promise<Admin | null> {
  const s = await getAdminSession();
  return s?.mfaOk ? (s as Admin) : null;
}

export async function requireAdmin(): Promise<Admin> {
  const s = await getAdminSession();
  if (!s) redirect("/yonetici/giris");
  if (!s.mfaOk) redirect("/yonetici/dogrula");
  return s as Admin;
}

/** Kod ekrani: sadece sifresi dogrulanmis, kodu henuz girilmemis oturum */
export async function requirePartialAdmin(): Promise<AdminSession> {
  const s = await getAdminSession();
  if (!s) redirect("/yonetici/giris");
  if (s.mfaOk) redirect("/yonetici");
  return s;
}

export async function destroyAdminSession() {
  const s = await getAdminSession();
  if (s) await db.execute(sql`select admin_session_delete(${s.sessionId}::uuid)`);
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function adminAudit(adminId: string, action: string, target: string | null, meta: Record<string, unknown> = {}) {
  await db.execute(sql`select admin_audit_add(${adminId}::uuid, ${action}, ${target}, ${JSON.stringify(meta)}::jsonb)`);
}
