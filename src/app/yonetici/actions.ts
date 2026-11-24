"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { randomBytes } from "node:crypto";
import {
  adminAudit, adminIpAllowed, checkAdminCredentials, createPartialAdminSession, destroyAdminSession, recordAdminLogin,
  requireAdmin, requirePartialAdmin, upgradeAdminSession, type Admin, type AdminSession,
} from "@/lib/admin-auth";
import { issueBackupCodes, useBackupCode, verifyAdminCode } from "@/lib/admin-mfa";
import { notifyAdminLogin, notifyOwnerStatus } from "@/lib/admin-notify";
import { sha256 } from "@/lib/auth";
import { deviceLabel } from "@/lib/device";
import { env } from "@/lib/env";
import { done, fail, formToObject, zodErrors, zUuid, type ActionResult } from "@/lib/action";
import { createInvite } from "@/lib/invites";
import { limit } from "@/lib/rate-limit";
import { verifyHuman } from "@/lib/turnstile";
import { clientIp, userAgent } from "@/lib/request";

// ---------------- Giris / cikis ----------------
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

export async function adminLoginAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("E-posta veya şifre hatalı.");
  const { email, password } = parsed.data;
  const ip = await clientIp();
  if (!(await limit("adminLoginPerIp", ip)) || !(await limit("adminLoginPerEmail", email))) {
    return fail("Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin.");
  }
  if (!(await adminIpAllowed())) return fail("E-posta veya şifre hatalı.");
  if (!(await verifyHuman(fd, ip))) return fail("Robot doğrulaması tamamlanmadı. Kutucuğun yüklenmesini bekleyip tekrar deneyin.");
  const r = await checkAdminCredentials(email, password);
  // Basari sayaci sifirlamasi ikinci adimdan sonra yapilir (sifreyi bilen biri kod denemesi icin kilidi sifirlayamasin)
  if (r.adminId && !r.ok) await recordAdminLogin(r.adminId, false, ip);
  if (!r.ok) return fail(r.reason === "locked" ? "Hesap 15 dakika kilitlendi." : "E-posta veya şifre hatalı.");
  await createPartialAdminSession(r.adminId!, { ip, userAgent: await userAgent() });
  redirect("/yonetici/dogrula");
}

// ---------------- Iki adimli giris ----------------
async function finishLogin(s: AdminSession) {
  const ip = await clientIp();
  const ua = await userAgent();
  await recordAdminLogin(s.adminId, true, ip);
  await upgradeAdminSession(s.sessionId);
  after(() => notifyAdminLogin({ to: s.email, name: s.name, device: deviceLabel(ua), ip }).catch(() => {}));
}

/** Kurulu iki adimli giris: authenticator kodu ya da yedek kod */
export async function verifyMfaAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const s = await requirePartialAdmin();
  if (!s.totpEnabled) redirect("/yonetici/dogrula");
  if (!(await limit("adminMfaPerAdmin", s.adminId))) return fail("Çok fazla deneme yapıldı. 15 dakika sonra tekrar giriş yapın.");
  const code = String(fd.get("code") ?? "").trim().slice(0, 20);
  const ok = /^\d{3}\s?\d{3}$/.test(code) ? await verifyAdminCode(s.adminId, code, false) : await useBackupCode(s.adminId, code);
  if (!ok) {
    await recordAdminLogin(s.adminId, false, await clientIp());
    return fail("Kod hatalı ya da süresi geçmiş. Uygulamadaki güncel kodu girin.");
  }
  await finishLogin(s);
  redirect("/yonetici");
}

export type SetupResult = { ok: true; codes: string[] } | { ok: false; error: string } | null;

/** Ilk giriste iki adimli giris kurulumu: kod dogrulaninca etkinlesir, yedek kodlar bir kez gosterilir */
export async function setupMfaAction(_: SetupResult, fd: FormData): Promise<SetupResult> {
  const s = await requirePartialAdmin();
  if (s.totpEnabled) return { ok: false, error: "İki adımlı giriş zaten kurulu." };
  if (!(await limit("adminMfaPerAdmin", s.adminId))) return { ok: false, error: "Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin." };
  const code = String(fd.get("code") ?? "").trim().slice(0, 10);
  // Yedek kodlar etkinlestirmeden ONCE yazilir: etkin olup yedek kodu olmayan hesap kalmasin
  const codes = await issueBackupCodes(s.adminId);
  if (!(await verifyAdminCode(s.adminId, code, true))) {
    return { ok: false, error: "Kod hatalı. Uygulamaya eklediğiniz hesaptaki güncel 6 haneli kodu girin." };
  }
  await finishLogin(s);
  return { ok: true, codes };
}

export async function adminLogoutAction() {
  await destroyAdminSession();
  redirect("/yonetici/giris");
}

// ---------------- Ortak koruma ----------------
function adminAction<S extends z.ZodType>(schema: S, fn: (admin: Admin, input: z.infer<S>) => Promise<ActionResult>) {
  return async (_prev: ActionResult, fd: FormData): Promise<ActionResult> => {
    const admin = await requireAdmin();
    if (!(await limit("adminMutationPerAdmin", admin.adminId))) return fail("Çok fazla istek. Biraz bekleyin.");
    const parsed = schema.safeParse(formToObject(fd));
    if (!parsed.success) return fail("Lütfen alanları kontrol edin.", zodErrors(parsed.error));
    return fn(admin, parsed.data);
  };
}

// ---------------- Salonlar ----------------
export const setTenantStatusAction = adminAction(
  z.object({
    tenantId: zUuid,
    status: z.enum(["active", "suspended"]),
    note: z.string().trim().max(300, "En fazla 300 karakter").optional(),
  }),
  async (admin, d) => {
    const [r] = await db.execute<{ tenant_name: string; slug: string; owner_email: string | null; owner_name: string | null; old_status: string }>(
      sql`select * from platform_set_tenant_status(${admin.adminId}::uuid, ${d.tenantId}::uuid, ${d.status}, ${d.note ?? null})`,
    );
    if (!r) return fail("Salon bulunamadı.");
    if (r.owner_email && r.old_status !== d.status) {
      const to = r.owner_email;
      after(() =>
        notifyOwnerStatus({
          to, name: r.owner_name ?? "", salonName: r.tenant_name, status: d.status,
          reactivated: r.old_status === "suspended", note: d.note,
        }).catch(() => {}),
      );
    }
    revalidatePath("/yonetici", "layout");
    return done(d.status === "active" ? `${r.tenant_name} açıldı; sahibine e-posta gönderildi.` : `${r.tenant_name} askıya alındı.`);
  },
);

// ---------------- Davetler ----------------
export type InviteResult = { ok: true; link: string; expiresAt: string } | { ok: false; error: string } | null;

export async function createInviteAction(_: InviteResult, fd: FormData): Promise<InviteResult> {
  const admin = await requireAdmin();
  if (!(await limit("adminMutationPerAdmin", admin.adminId))) return { ok: false, error: "Çok fazla istek. Biraz bekleyin." };
  const p = z
    .object({ note: z.string().trim().max(120, "En fazla 120 karakter"), days: z.coerce.number().int().min(1).max(30) })
    .safeParse(formToObject(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Geçersiz bilgi" };
  const inv = await createInvite(admin.adminId, p.data.note, p.data.days);
  revalidatePath("/yonetici/davetler");
  return { ok: true, link: inv.link, expiresAt: inv.expiresAt.toISOString() };
}

export const revokeInviteAction = adminAction(z.object({ id: zUuid }), async (admin, d) => {
  const [r] = await db.execute<{ ok: boolean }>(sql`select platform_invite_revoke(${admin.adminId}::uuid, ${d.id}::uuid) as ok`);
  revalidatePath("/yonetici/davetler");
  return r?.ok ? done("Davet iptal edildi.") : fail("Bu davet zaten kullanılmış ya da iptal edilmiş.");
});

// ---------------- Hatalar ----------------
export const resolveLogAction = adminAction(z.object({ id: zUuid }), async (admin, d) => {
  await db.execute(sql`select platform_log_resolve(${admin.adminId}::uuid, ${d.id}::uuid)`);
  revalidatePath("/yonetici", "layout");
  return done();
});

// ---------------- Guvenlik ----------------
export const revokeAdminSessionAction = adminAction(z.object({ id: zUuid }), async (admin, d) => {
  if (d.id === admin.sessionId) return fail("Bu cihazdan çıkmak için Çıkış'a basın.");
  await db.execute(sql`select admin_session_revoke(${admin.adminId}::uuid, ${d.id}::uuid)`);
  revalidatePath("/yonetici/guvenlik");
  return done("Oturum kapatıldı.");
});

export const revokeOtherAdminSessionsAction = adminAction(z.object({}), async (admin) => {
  const [r] = await db.execute<{ n: number }>(sql`select admin_sessions_revoke_others(${admin.adminId}::uuid, ${admin.sessionId}::uuid) as n`);
  revalidatePath("/yonetici/guvenlik");
  return done(`${r?.n ?? 0} oturum kapatıldı.`);
});

/** Yeni yedek kodlar: guncel authenticator kodu ister (oturumu acik kalan biri kodlari ele geciremesin) */
export async function regenerateBackupCodesAction(_: SetupResult, fd: FormData): Promise<SetupResult> {
  const admin = await requireAdmin();
  if (!(await limit("adminMfaPerAdmin", admin.adminId))) return { ok: false, error: "Çok fazla deneme yapıldı. Biraz bekleyin." };
  if (!(await verifyAdminCode(admin.adminId, String(fd.get("code") ?? "").slice(0, 10), false))) {
    return { ok: false, error: "Authenticator kodu hatalı." };
  }
  const codes = await issueBackupCodes(admin.adminId);
  revalidatePath("/yonetici/guvenlik");
  return { ok: true, codes };
}

// ---------------- Destek: salon sahibine sifre sifirlama linki ----------------
export type LinkResult = { ok: true; link: string; to: string } | { ok: false; error: string } | null;

/** E-posta gitmezse: yonetici linki uretir, berbere WhatsApp'tan gonderir. 60 dk gecerli, tek kullanimlik. */
export async function ownerResetLinkAction(_: LinkResult, fd: FormData): Promise<LinkResult> {
  const admin = await requireAdmin();
  if (!(await limit("adminMutationPerAdmin", admin.adminId))) return { ok: false, error: "Çok fazla istek. Biraz bekleyin." };
  const p = zUuid.safeParse(fd.get("tenantId"));
  if (!p.success) return { ok: false, error: "Geçersiz salon" };
  const [owner] = await db.execute<{ email: string; name: string; tenant_name: string }>(sql`select * from platform_owner(${p.data}::uuid)`);
  if (!owner) return { ok: false, error: "Salon sahibi bulunamadı." };
  const token = randomBytes(32).toString("base64url");
  const [r] = await db.execute<{ user_id: string }>(sql`select * from auth_create_reset(${owner.email}, ${sha256(token)}, ${60})`);
  if (!r) return { ok: false, error: "Link oluşturulamadı." };
  await adminAudit(admin.adminId, "owner.reset_link", p.data);
  return { ok: true, link: `${env().APP_ORIGIN}/sifre-yenile/${token}`, to: owner.name };
}

// ---------------- Abonelik ve kalici silme ----------------
export const setPaidUntilAction = adminAction(
  z.object({ tenantId: zUuid, until: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih"), z.literal("")]) }),
  async (admin, d) => {
    await db.execute(sql`select platform_set_paid_until(${admin.adminId}::uuid, ${d.tenantId}::uuid, ${d.until || null}::date)`);
    revalidatePath("/yonetici", "layout");
    return done(d.until ? "Ödeme tarihi güncellendi." : "Abonelik takibi kaldırıldı.");
  },
);

/** KVKK silme talebi / ayrilan salon: sadece askidaki salon, kisa adi yazilarak. Geri alinamaz. */
export const deleteTenantAction = adminAction(
  z.object({ tenantId: zUuid, confirm: z.string().trim().min(1, "Salonun kısa adını yazın").max(60) }),
  async (admin, d) => {
    const [r] = await db.execute<{ r: string }>(sql`select platform_delete_tenant(${admin.adminId}::uuid, ${d.tenantId}::uuid, ${d.confirm}) as r`);
    if (r?.r === "askida_degil") return fail("Önce salonu askıya alın.");
    if (r?.r === "onay_hatali") return fail("Yazdığınız kısa ad salonla eşleşmiyor.");
    if (r?.r !== "ok") return fail("Salon bulunamadı.");
    revalidatePath("/yonetici", "layout");
    return done("Salon ve tüm verileri kalıcı olarak silindi.");
  },
);
