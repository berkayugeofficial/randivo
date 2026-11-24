import "server-only";
import { z } from "zod";
import { requireOwner, requireUser, type SessionUser } from "./auth";
import { limit } from "./rate-limit";
import { BookingError } from "./booking";
import { logEvent } from "./logger";

export type ActionResult = { ok: boolean; message?: string; fieldErrors?: Record<string, string> } | null;

export const fail = (message: string, fieldErrors?: Record<string, string>): ActionResult => ({ ok: false, message, fieldErrors });
export const done = (message?: string): ActionResult => ({ ok: true, message });

/** FormData -> nesne (ayni isimli tekrarli alanlar dizi olur) */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (typeof v !== "string") continue;
    if (k in out) out[k] = ([] as unknown[]).concat(out[k], v);
    else out[k] = v;
  }
  return out;
}

export function zodErrors(err: z.ZodError): Record<string, string> {
  const fe: Record<string, string> = {};
  for (const i of err.issues) {
    const key = i.path.join(".") || "_";
    fe[key] ??= i.message;
  }
  return fe;
}

/**
 * Tum panel aksiyonlari icin ortak koruma: oturum + (istege bagli) sahip rolu + rate limit + girdi dogrulama
 * + beklenmeyen hatalarda ic detay sizdirmama.
 * Next.js Server Actions ayrica Origin/Host kontrolu ile CSRF'e karsi korur.
 */
export function action<S extends z.ZodType>(
  opts: { owner?: boolean; schema: S; /** Hesap islemleri (sifre, oturum): onay beklerken de yapilabilir */ account?: boolean },
  fn: (user: SessionUser, input: z.infer<S>) => Promise<ActionResult>,
) {
  return async (_prev: ActionResult, fd: FormData): Promise<ActionResult> => {
    const user = opts.owner ? await requireOwner() : await requireUser();
    // Onay bekleyen / askidaki salon panelde islem yapamaz (sayfalar zaten kilitli; bu sunucu tarafi garanti)
    if (user.tenantStatus !== "active" && !opts.account) {
      return fail(user.tenantStatus === "pending" ? "Salonunuz henüz onaylanmadı." : "Salonunuzun hesabı geçici olarak durduruldu.");
    }
    if (!(await limit("mutationPerUser", user.userId))) return fail("Çok fazla istek. Lütfen biraz bekleyin.");
    const parsed = opts.schema.safeParse(formToObject(fd));
    if (!parsed.success) return fail("Lütfen alanları kontrol edin.", zodErrors(parsed.error));
    try {
      return await fn(user, parsed.data);
    } catch (err) {
      if (err instanceof BookingError) return fail(err.message);
      if (isNextControlFlow(err)) throw err;
      void logEvent({ code: "action.unexpected", source: "panel", tenantId: user.tenantId, error: err });
      return fail("Beklenmeyen bir hata oluştu.");
    }
  };
}

function isNextControlFlow(err: unknown) {
  const d = (err as { digest?: unknown })?.digest;
  return typeof d === "string" && (d.startsWith("NEXT_REDIRECT") || d.startsWith("NEXT_NOT_FOUND") || d.startsWith("NEXT_HTTP_ERROR"));
}

// Ortak alan semalari
export const zUuid = z.string().uuid("Geçersiz seçim");
export const zName = z.string().trim().min(1, "Zorunlu").max(120, "Çok uzun");
/** Tum hesaplar icin ayni sifre kurali (kayit, sifre sifirlama, ekip hesabi) */
export const zPassword = z
  .string()
  .min(10, "Şifre en az 10 karakter olmalı")
  .max(200)
  .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Şifre harf ve rakam içermeli");
export const zOptText = (max: number) =>
  z.string().trim().max(max, "Çok uzun").optional().transform((v) => (v ? v : null));
