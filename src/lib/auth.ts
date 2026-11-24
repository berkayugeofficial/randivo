import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { eq, sql } from "drizzle-orm";
import { db, withTenant } from "@/db/client";
import { sessions, tenants, users, type TenantStatus } from "@/db/schema";

// OWASP onerisi: Argon2id, 19 MiB bellek, 2 iterasyon
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const SESSION_DAYS = 30;
const isProd = process.env.NODE_ENV === "production";
// __Host- oneki: sadece HTTPS, alan adi belirtilemez, path=/ -> cerez enjeksiyonuna karsi koruma
export const SESSION_COOKIE = isProd ? "__Host-sid" : "sid";

export const hashPassword = (pw: string) => hash(pw, ARGON);
export const verifyPassword = (passwordHash: string, pw: string) => verify(passwordHash, pw).catch(() => false);
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// Kullanici yoksa bile ayni surede yanit vermek icin sahte ozet (kullanici adi tahminini zorlastirir)
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hash(randomBytes(16).toString("hex"), ARGON));

export type LoginResult = { ok: true; userId: string; tenantId: string } | { ok: false; reason: "invalid" | "locked" };

export async function checkCredentials(email: string, password: string): Promise<LoginResult> {
  const rows = await db.execute<{
    id: string; tenant_id: string; password_hash: string; locked_until: Date | null;
  }>(sql`select * from auth_find_user(${email})`);
  const u = rows[0];
  if (!u) {
    await verify(await getDummyHash(), password).catch(() => false);
    return { ok: false, reason: "invalid" };
  }
  if (u.locked_until && new Date(u.locked_until) > new Date()) return { ok: false, reason: "locked" };
  const ok = await verify(u.password_hash, password).catch(() => false);
  await db.execute(sql`select auth_record_login(${u.id}::uuid, ${ok})`);
  return ok ? { ok: true, userId: u.id, tenantId: u.tenant_id } : { ok: false, reason: "invalid" };
}

export async function createSession(userId: string, tenantId: string, meta: { ip: string; userAgent: string }) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await withTenant(tenantId, (tx) =>
    tx.insert(sessions).values({ userId, tenantId, tokenHash: sha256(token), expiresAt, ip: meta.ip, userAgent: meta.userAgent }),
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: isProd, sameSite: "lax", path: "/", expires: expiresAt,
  });
}

export type SessionUser = {
  sessionId: string;
  userId: string;
  tenantId: string;
  name: string;
  email: string;
  role: "owner" | "staff";
  tenantName: string;
  timezone: string;
  emailVerified: boolean;
  /** Salon onaylanmadan (pending) ya da askidayken (suspended) panel kilitli */
  tenantStatus: TenantStatus;
  tenantStatusNote: string | null;
  /** Abonelik bitis tarihi (YYYY-MM-DD); null: takip edilmiyor */
  tenantPaidUntil: string | null;
};

/** Istek basina bir kez calisir (React cache). Gecersiz oturumda null. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await db.execute<{ session_id: string; user_id: string; tenant_id: string }>(
    sql`select * from auth_find_session(${sha256(token)})`,
  );
  const s = rows[0];
  if (!s) return null;
  return withTenant(s.tenant_id, async (tx) => {
    const [row] = await tx
      .select({
        name: users.name, email: users.email, role: users.role, tenantName: tenants.name, timezone: tenants.timezone,
        emailVerifiedAt: users.emailVerifiedAt, tenantStatus: tenants.status, tenantStatusNote: tenants.statusNote, tenantPaidUntil: tenants.paidUntil,
      })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(eq(users.id, s.user_id));
    if (!row) return null;
    const { emailVerifiedAt, ...rest } = row;
    return { sessionId: s.session_id, userId: s.user_id, tenantId: s.tenant_id, ...rest, emailVerified: !!emailVerifiedAt };
  });
});

export async function requireUser(): Promise<SessionUser> {
  const s = await getSession();
  if (!s) redirect("/giris");
  return s;
}

export async function requireOwner(): Promise<SessionUser> {
  const s = await requireUser();
  if (s.role !== "owner") redirect("/panel?hata=yetki");
  return s;
}

/** Sunucu aksiyonlari icin: salon onayli (active) degilse panel ana sayfasina (bekleme ekrani) yonlendirir */
export async function requireActiveUser(): Promise<SessionUser> {
  const s = await requireUser();
  if (s.tenantStatus !== "active") redirect("/panel");
  return s;
}

export async function requireActiveOwner(): Promise<SessionUser> {
  const s = await requireOwner();
  if (s.tenantStatus !== "active") redirect("/panel");
  return s;
}

export async function destroySession() {
  const s = await getSession();
  if (s) await withTenant(s.tenantId, (tx) => tx.delete(sessions).where(eq(sessions.id, s.sessionId)));
  (await cookies()).delete(SESSION_COOKIE);
}
