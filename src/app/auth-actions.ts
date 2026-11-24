"use server";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { checkCredentials, createSession, destroySession, hashPassword } from "@/lib/auth";
import { limit } from "@/lib/rate-limit";
import { clientIp, userAgent } from "@/lib/request";
import { fail, formToObject, zodErrors, type ActionResult } from "@/lib/action";
import { pgCode } from "@/lib/booking";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Geçersiz e-posta").max(200),
  password: z.string().min(1, "Zorunlu").max(200),
});

export async function loginAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("E-posta veya şifre hatalı.");
  const ip = await clientIp();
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
  password: z
    .string()
    .min(10, "Şifre en az 10 karakter olmalı")
    .max(200)
    .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Şifre harf ve rakam içermeli"),
});

export async function registerAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const ip = await clientIp();
  if (!(await limit("registerPerIp", ip))) return fail("Çok fazla kayıt denemesi. Daha sonra tekrar deneyin.");
  const parsed = registerSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("Lütfen alanları kontrol edin.", zodErrors(parsed.error));
  const d = parsed.data;
  let ids: { tenant_id: string; user_id: string } | undefined;
  try {
    const rows = await db.execute<{ tenant_id: string; user_id: string }>(
      sql`select * from register_tenant(${d.salonName}, ${d.slug}, ${d.email}, ${d.ownerName}, ${await hashPassword(d.password)})`,
    );
    ids = rows[0];
  } catch (err) {
    if (pgCode(err) === "23505") return fail("Bu e-posta veya salon adresi zaten kullanılıyor.");
    console.error("kayit hatasi", err);
    return fail("Kayıt oluşturulamadı.");
  }
  if (!ids) return fail("Kayıt oluşturulamadı.");
  await createSession(ids.user_id, ids.tenant_id, { ip, userAgent: await userAgent() });
  redirect("/panel/yonetim?hosgeldin=1");
}

export async function logoutAction() {
  await destroySession();
  redirect("/giris");
}
