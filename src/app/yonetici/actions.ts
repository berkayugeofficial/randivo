"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { checkAdminCredentials, createAdminSession, destroyAdminSession, recordAdminLogin, requireAdmin, type Admin } from "@/lib/admin-auth";
import { notifyOwnerStatus } from "@/lib/admin-notify";
import { done, fail, formToObject, zodErrors, zUuid, type ActionResult } from "@/lib/action";
import { createInvite } from "@/lib/invites";
import { limit } from "@/lib/rate-limit";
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
  const r = await checkAdminCredentials(email, password);
  if (r.adminId) await recordAdminLogin(r.adminId, r.ok, ip);
  if (!r.ok) return fail(r.reason === "locked" ? "Hesap 15 dakika kilitlendi." : "E-posta veya şifre hatalı.");
  await createAdminSession(r.adminId!, { ip, userAgent: await userAgent() });
  redirect("/yonetici");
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
