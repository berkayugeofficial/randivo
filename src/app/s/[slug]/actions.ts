"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { done, fail, formToObject, zodErrors, type ActionResult } from "@/lib/action";
import { BookingError } from "@/lib/booking";
import { normalizePhone } from "@/lib/phone";
import {
  cancelManagedBooking, confirmManagedBooking, findManagedBooking, findPublicTenant, isBookingToken, managedTimes, publicBook, publicTimes,
  rescheduleManagedBooking, SLUG_RE,
} from "@/lib/public-booking";
import { limit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { logEvent } from "@/lib/logger";
import { verifyHuman } from "@/lib/turnstile";
import { hhmmToMinutes, isValidDay, zonedToUtc } from "@/lib/time";

const zDay = z.string().refine(isValidDay, "Geçersiz tarih");
const zOptUuid = z.union([z.string().uuid(), z.literal("")]).optional();

/** Musteri sayfasi icin bos saatler (giris gerektirmez; IP basina sinirli) */
export async function publicSlotsAction(input: { slug: string; day: string; serviceId: string; staffId?: string }) {
  const p = z.object({ slug: z.string().regex(SLUG_RE), day: zDay, serviceId: z.string().uuid(), staffId: zOptUuid }).safeParse(input);
  if (!p.success) return { ok: false as const, error: "Geçersiz seçim" };
  if (!(await limit("publicSlotsPerIp", await clientIp()))) return { ok: false as const, error: "Çok fazla istek. Biraz bekleyip tekrar deneyin." };
  const t = await findPublicTenant(p.data.slug);
  if (!t) return { ok: false as const, error: "Bu salon şu an online randevu almıyor" };
  try {
    const times = await publicTimes(t, { day: p.data.day, serviceId: p.data.serviceId, staffId: p.data.staffId || undefined });
    return { ok: true as const, times };
  } catch (err) {
    if (err instanceof BookingError) return { ok: false as const, error: err.message };
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: t.id, error: err, detail: { adim: "bos-saat" } });
    return { ok: false as const, error: "Boş saatler alınamadı" };
  }
}

const bookSchema = z.object({
  slug: z.string().regex(SLUG_RE),
  serviceId: z.string().uuid("Hizmet seçin"),
  staffId: zOptUuid,
  day: zDay,
  time: z.string().refine((v) => hhmmToMinutes(v) !== null, "Saat seçin"),
  customerName: z.string().trim().min(2, "Adınızı ve soyadınızı yazın").max(120, "Çok uzun"),
  customerPhone: z.string().trim().max(32).transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) ctx.addIssue({ code: "custom", message: "Geçerli bir cep telefonu girin" });
    return n ?? "";
  }),
  notes: z.string().trim().max(300, "Not çok uzun").optional().transform((v) => v || null),
  consent: z.literal("on", { message: "Devam etmek için onay kutusunu işaretleyin" }),
  // Bot tuzagi: insanlar bu alani gormez, doldurmaz
  website: z.string().max(0).optional(),
});

export async function publicBookAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const ip = await clientIp();
  if (!(await verifyHuman(fd, ip))) return fail("Robot doğrulaması tamamlanmadı. Kutucuğun yüklenmesini bekleyip tekrar deneyin.");
  const parsed = bookSchema.safeParse(formToObject(fd));
  if (!parsed.success) {
    const fe = zodErrors(parsed.error);
    if (fe.website) return fail("İstek reddedildi.");
    return fail("Lütfen bilgileri kontrol edin.", fe);
  }
  const d = parsed.data;
  if (!(await limit("publicBookPerIp", ip))) return fail("Çok fazla randevu denemesi yapıldı. Lütfen salonu arayın.");
  const t = await findPublicTenant(d.slug);
  if (!t) return fail("Bu salon şu an online randevu almıyor.");
  if (!(await limit("publicBookPerPhone", `${t.id}:${d.customerPhone}`))) {
    return fail("Bu numarayla bugün çok fazla randevu denemesi yapıldı. Lütfen salonu arayın.");
  }

  let token: string;
  try {
    token = await publicBook(t, {
      serviceId: d.serviceId,
      staffId: d.staffId || undefined,
      day: d.day,
      startsAt: zonedToUtc(d.day, hhmmToMinutes(d.time)!, t.timezone),
      customerName: d.customerName,
      customerPhone: d.customerPhone,
      notes: d.notes,
    });
  } catch (err) {
    if (err instanceof BookingError) {
      return fail(err.code === "outside_hours" ? "Bu saat az önce doldu ya da artık uygun değil. Lütfen başka bir saat seçin." : err.message);
    }
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: t.id, error: err, detail: { adim: "randevu-al" } });
    return fail("Randevu oluşturulamadı. Lütfen tekrar deneyin.");
  }
  redirect(`/randevum/${token}?yeni=1`);
}

export async function confirmBookingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const token = String(fd.get("token") ?? "");
  if (!isBookingToken(token)) return fail("Bağlantı geçersiz.");
  if (!(await limit("publicManagePerIp", await clientIp()))) return fail("Çok fazla istek. Daha sonra tekrar deneyin.");
  try {
    await confirmManagedBooking(token);
  } catch (err) {
    if (err instanceof BookingError) return fail(err.message);
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: null, error: err, detail: { adim: "onay" } });
    return fail("Onay kaydedilemedi. Lütfen salonu arayın.");
  }
  revalidatePath(`/randevum/${token}`);
  return done("Teşekkürler, sizi bekliyoruz!");
}

/** Musterinin kendi randevusu icin yeni bos saatler (ayni hizmet ve berber) */
export async function manageTimesAction(input: { token: string; day: string }) {
  if (typeof input?.token !== "string" || !isBookingToken(input.token) || !isValidDay(String(input.day))) {
    return { ok: false as const, error: "Geçersiz seçim" };
  }
  if (!(await limit("publicSlotsPerIp", await clientIp()))) return { ok: false as const, error: "Çok fazla istek. Biraz bekleyip tekrar deneyin." };
  try {
    const b = await findManagedBooking(input.token);
    if (!b || !b.canCancel) return { ok: false as const, error: "Bu randevunun saati artık değiştirilemiyor" };
    return { ok: true as const, times: await managedTimes(b, input.day) };
  } catch (err) {
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: null, error: err, detail: { adim: "saat-degistirme" } });
    return { ok: false as const, error: "Boş saatler alınamadı" };
  }
}

export async function rescheduleBookingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const token = String(fd.get("token") ?? "");
  const day = String(fd.get("day") ?? "");
  const time = String(fd.get("time") ?? "");
  if (!isBookingToken(token)) return fail("Bağlantı geçersiz.");
  if (!time) return fail("Yeni bir saat seçin.");
  if (!(await limit("publicManagePerIp", await clientIp()))) return fail("Çok fazla istek. Daha sonra tekrar deneyin.");
  try {
    await rescheduleManagedBooking(token, day, time);
  } catch (err) {
    if (err instanceof BookingError) return fail(err.message);
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: null, error: err, detail: { adim: "saat-degistirme" } });
    return fail("Saat değiştirilemedi. Lütfen salonu arayın.");
  }
  revalidatePath(`/randevum/${token}`);
  redirect(`/randevum/${token}?degisti=1`);
}

export async function cancelBookingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const token = String(fd.get("token") ?? "");
  if (!isBookingToken(token)) return fail("Bağlantı geçersiz.");
  if (!(await limit("publicManagePerIp", await clientIp()))) return fail("Çok fazla istek. Daha sonra tekrar deneyin.");
  try {
    await cancelManagedBooking(token);
  } catch (err) {
    if (err instanceof BookingError) return fail(err.message);
    void logEvent({ code: "booking.online", source: "online-randevu", tenantId: null, error: err, detail: { adim: "iptal" } });
    return fail("Randevu iptal edilemedi. Lütfen salonu arayın.");
  }
  revalidatePath(`/randevum/${token}`);
  return done("Randevunuz iptal edildi.");
}
