"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { sessions, users } from "@/db/schema";
import { action, done, fail, zPassword, zUuid } from "@/lib/action";
import { audit } from "@/lib/audit";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { sendEmailVerification } from "@/lib/email-verification";
import { limit } from "@/lib/rate-limit";
import { noticeMail, sendMail } from "@/lib/mail";
import { pgCode } from "@/lib/booking";

const PATH = "/panel/hesap";

/** Sifre degistirme: mevcut sifre sorulur; basarida bu cihaz disindaki tum oturumlar kapanir. */
export const changePasswordAction = action(
  {
    account: true,
    schema: z
      .object({ current: z.string().min(1, "Mevcut şifrenizi girin").max(200), password: zPassword, password2: z.string() })
      .refine((d) => d.password === d.password2, { message: "Yeni şifreler aynı değil", path: ["password2"] })
      .refine((d) => d.password !== d.current, { message: "Yeni şifre eskisiyle aynı olamaz", path: ["password"] }),
  },
  async (user, d) => {
    if (!(await limit("passwordChangePerUser", user.userId))) return fail("Çok fazla deneme yapıldı. Bir saat sonra tekrar deneyin.");
    const [row] = await withTenant(user.tenantId, (tx) =>
      tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.userId)),
    );
    if (!row || !(await verifyPassword(row.hash, d.current))) return fail("Mevcut şifre hatalı.", { current: "Mevcut şifre hatalı" });
    const newHash = await hashPassword(d.password);
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(users).set({ passwordHash: newHash }).where(eq(users.id, user.userId));
      await tx.delete(sessions).where(and(eq(sessions.userId, user.userId), ne(sessions.id, user.sessionId)));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "auth.password_change", entity: "user", entityId: user.userId });
    });
    revalidatePath(PATH);
    return done("Şifreniz değiştirildi. Diğer cihazlardaki oturumlar kapatıldı.");
  },
);

/** Tek bir oturumu kapatir (sadece kendi oturumlari; bu cihaz haric) */
export const revokeSessionAction = action({ account: true, schema: z.object({ id: zUuid }) }, async (user, d) => {
  if (d.id === user.sessionId) return fail("Bu cihazdan çıkmak için Çıkış yap düğmesini kullanın.");
  await withTenant(user.tenantId, async (tx) => {
    await tx.delete(sessions).where(and(eq(sessions.id, d.id), eq(sessions.userId, user.userId)));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "auth.session_revoke", entity: "session", entityId: d.id });
  });
  revalidatePath(PATH);
  return done("Oturum kapatıldı");
});

/** Bu cihaz disindaki tum oturumlari kapatir (telefon kayboldu, baskasi girmis olabilir...) */
export const revokeOtherSessionsAction = action({ account: true, schema: z.object({}) }, async (user) => {
  const n = await withTenant(user.tenantId, async (tx) => {
    const res = await tx.delete(sessions)
      .where(and(eq(sessions.userId, user.userId), ne(sessions.id, user.sessionId)))
      .returning({ id: sessions.id });
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "auth.sessions_revoke_others", entity: "user", entityId: user.userId, meta: { count: res.length } });
    return res.length;
  });
  revalidatePath(PATH);
  return done(n ? `${n} cihazdaki oturum kapatıldı` : "Başka açık oturum yok");
});

/** Dogrulama e-postasini tekrar gonder */
export const resendVerificationAction = action({ account: true, schema: z.object({}) }, async (user) => {
  if (user.emailVerified) return done("E-postanız zaten doğrulanmış");
  if (!(await limit("verifyResendPerUser", user.userId))) return fail("Çok fazla istek. Bir saat sonra tekrar deneyin.");
  await sendEmailVerification(user.userId);
  return done(`Doğrulama bağlantısı ${user.email} adresine gönderildi. Gelen kutunuzu (ve gereksiz klasörünü) kontrol edin.`);
});

/**
 * E-posta degistirme: mevcut sifre sorulur (oturumu ele geciren biri adresi degistirip hesabi calamasin).
 * Yeni adres dogrulanmamis olarak baslar ve dogrulama baglantisi gider; eski adrese bilgi e-postasi gider.
 */
export const changeEmailAction = action(
  {
    account: true,
    schema: z.object({
      email: z.string().trim().toLowerCase().email("Geçersiz e-posta").max(200),
      current: z.string().min(1, "Şifrenizi girin").max(200),
    }),
  },
  async (user, d) => {
    if (!(await limit("emailChangePerUser", user.userId))) return fail("Çok fazla deneme yapıldı. Bir saat sonra tekrar deneyin.");
    if (d.email === user.email.toLowerCase()) return fail("Bu zaten kullandığınız adres.", { email: "Aynı adres" });
    const [row] = await withTenant(user.tenantId, (tx) => tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.userId)));
    if (!row || !(await verifyPassword(row.hash, d.current))) return fail("Şifre hatalı.", { current: "Şifre hatalı" });
    try {
      await withTenant(user.tenantId, async (tx) => {
        await tx.update(users).set({ email: d.email, emailVerifiedAt: null }).where(eq(users.id, user.userId));
        await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "auth.email_change", entity: "user", entityId: user.userId });
      });
    } catch (err) {
      if (pgCode(err) === "23505") return fail("Bu e-posta başka bir hesapta kullanılıyor.", { email: "Kullanımda" });
      throw err;
    }
    const old = user.email;
    after(async () => {
      await sendEmailVerification(user.userId).catch(() => {});
      await sendMail(noticeMail({
        to: old,
        name: user.name,
        subject: "E-posta adresiniz değiştirildi",
        paragraphs: [
          `Berber Randevu hesabınızın e-posta adresi ${d.email} olarak değiştirildi.`,
          "Bu değişikliği siz yapmadıysanız hemen bizimle iletişime geçin.",
        ],
      })).catch(() => {});
    });
    revalidatePath(PATH);
    return done(`Adresiniz değişti. ${d.email} adresine gelen bağlantıyla doğrulayın; girişte artık bu adresi kullanın.`);
  },
);
