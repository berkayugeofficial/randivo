"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { TERMS_VERSION } from "@/lib/legal";
import { checkCredentials, createSession, destroySession, hashPassword, sha256 } from "@/lib/auth";
import { env } from "@/lib/env";
import { sendEmailVerification } from "@/lib/email-verification";
import { passwordResetMail, sendMail } from "@/lib/mail";
import { limit } from "@/lib/rate-limit";
import { clientIp, userAgent } from "@/lib/request";
import { done, fail, formToObject, zPassword, zodErrors, type ActionResult } from "@/lib/action";
import { pgCode } from "@/lib/booking";
import { logEvent } from "@/lib/logger";
import { verifyHuman } from "@/lib/turnstile";
import { INVITE_RE } from "@/lib/invites";
import { notifyAdminsNewSalon } from "@/lib/admin-notify";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Geçersiz e-posta").max(200),
  password: z.string().min(1, "Zorunlu").max(200),
});

export async function loginAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("E-posta veya şifre hatalı.");
  const ip = await clientIp();
  if (!(await verifyHuman(fd, ip))) return fail("Robot doğrulaması tamamlanmadı. Kutucuğun yüklenmesini bekleyip tekrar deneyin.");
  const { email, password } = parsed.data;
  if (!(await limit("loginPerIp", ip)) || !(await limit("loginPerEmail", email))) {
    return fail("Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin.");
  }
  const r = await checkCredentials(email, password);
  if (!r.ok) {
    return fail(r.reason === "locked" ? "Hesap geçici olarak kilitlendi. 15 dakika sonra deneyin." : "E-posta veya şifre hatalı.");
  }
  await createSession(r.userId, r.tenantId, { ip, userAgent: await userAgent() });
  redirect("/panel");
}

const registerSchema = z.object({
  salonName: z.string().trim().min(2, "En az 2 karakter").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "Sadece küçük harf, rakam ve tire (3-50 karakter)"),
  ownerName: z.string().trim().min(1, "Zorunlu").max(120),
  email: z.string().trim().toLowerCase().email("Geçersiz e-posta").max(200),
  password: zPassword,
  invite: z.string().regex(INVITE_RE, "Davet linki geçersiz"),
  terms: z.literal("on", { message: "Kullanım koşullarını kabul etmelisiniz" }),
});

/**
 * Salon kaydi sadece yoneticinin gonderdigi davet linkiyle yapilir (/kayit/<jeton>).
 * Salon "onay bekliyor" durumunda acilir; yonetici onaylayana kadar panel kilitli kalir.
 */
export async function registerAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const ip = await clientIp();
  if (!(await limit("registerPerIp", ip))) return fail("Çok fazla kayıt denemesi. Daha sonra tekrar deneyin.");
  if (!(await verifyHuman(fd, ip))) return fail("Robot doğrulaması tamamlanmadı. Kutucuğun yüklenmesini bekleyip tekrar deneyin.");
  const parsed = registerSchema.safeParse(formToObject(fd));
  if (!parsed.success) {
    return parsed.error.issues.some((i) => i.path[0] === "invite")
      ? fail("Davet linki geçersiz. Size gönderilen linki yeniden açın.")
      : fail("Lütfen alanları kontrol edin.", zodErrors(parsed.error));
  }
  const d = parsed.data;
  let ids: { tenant_id: string; user_id: string } | undefined;
  try {
    const rows = await db.execute<{ tenant_id: string; user_id: string }>(
      sql`select * from register_tenant_with_invite(${sha256(d.invite)}, ${d.salonName}, ${d.slug}, ${d.email}, ${d.ownerName}, ${await hashPassword(d.password)})`,
    );
    ids = rows[0];
  } catch (err) {
    const code = pgCode(err);
    if (code === "IV001") return fail("Bu davet linki kullanılmış, iptal edilmiş ya da süresi dolmuş. Yeni bir link isteyin.");
    if (code === "23505") return fail("Bu e-posta veya salon adresi zaten kullanılıyor.");
    void logEvent({ code: "auth.register", source: "kayit", error: err });
    return fail("Kayıt oluşturulamadı.");
  }
  if (!ids) return fail("Kayıt oluşturulamadı.");
  // Hangi kosul surumunu ne zaman kabul ettigi (KVKK veri isleme eki dahil)
  await withTenant(ids.tenant_id, (tx) =>
    tx.update(tenants).set({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION }).where(eq(tenants.id, ids!.tenant_id)),
  );
  await sendEmailVerification(ids.user_id).catch((err) => console.error("dogrulama e-postasi", (err as Error).message));
  after(() => notifyAdminsNewSalon({ salonName: d.salonName, ownerName: d.ownerName }).catch(() => {}));
  await createSession(ids.user_id, ids.tenant_id, { ip, userAgent: await userAgent() });
  redirect("/panel");
}

// ---------------- Sifre sifirlama ----------------
const RESET_TTL_MIN = 30;

export async function forgotPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = z.object({ email: loginSchema.shape.email }).safeParse(formToObject(fd));
  if (!parsed.success) return fail("Geçerli bir e-posta girin.");
  const { email } = parsed.data;
  const ip = await clientIp();
  if (!(await verifyHuman(fd, ip))) return fail("Robot doğrulaması tamamlanmadı. Kutucuğun yüklenmesini bekleyip tekrar deneyin.");
  // Ayni mesaj: e-postanin kayitli olup olmadigi disaridan anlasilamaz
  const sent = done("Bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderdik. Gelen kutunuzu (ve gereksiz klasörünü) kontrol edin.");
  if (!(await limit("resetPerIp", ip))) return fail("Çok fazla istek yapıldı. Bir saat sonra tekrar deneyin.");
  if (!(await limit("resetPerEmail", email))) return sent;

  const token = randomBytes(32).toString("base64url");
  const rows = await db.execute<{ user_id: string; tenant_id: string; name: string }>(
    sql`select * from auth_create_reset(${email}, ${sha256(token)}, ${RESET_TTL_MIN})`,
  );
  const u = rows[0];
  if (u) {
    const link = `${env().APP_ORIGIN}/sifre-yenile/${token}`;
    // Yanit suresi e-postanin kayitli olup olmadigini ele vermesin: gonderim yanittan sonra yapilir
    after(() => sendMail(passwordResetMail({ to: email, name: u.name, link, minutes: RESET_TTL_MIN })));
  }
  return sent;
}

export async function resetPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const ip = await clientIp();
  if (!(await limit("resetConsumePerIp", ip))) return fail("Çok fazla deneme yapıldı. Daha sonra tekrar deneyin.");
  const parsed = z
    .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: registerSchema.shape.password, password2: z.string() })
    .refine((d) => d.password === d.password2, { message: "Şifreler aynı değil", path: ["password2"] })
    .safeParse(formToObject(fd));
  if (!parsed.success) {
    const fe = zodErrors(parsed.error);
    if (fe.token) return fail("Bağlantı geçersiz. Yeni bir sıfırlama bağlantısı isteyin.");
    return fail("Lütfen alanları kontrol edin.", fe);
  }
  const rows = await db.execute<{ user_id: string; tenant_id: string }>(
    sql`select * from auth_consume_reset(${sha256(parsed.data.token)}, ${await hashPassword(parsed.data.password)})`,
  );
  if (!rows[0]) return fail("Bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir sıfırlama bağlantısı isteyin.");
  redirect("/giris?sifre=yenilendi");
}

export async function logoutAction() {
  await destroySession();
  redirect("/giris");
}
