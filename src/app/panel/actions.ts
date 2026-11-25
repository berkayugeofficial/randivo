"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { audit } from "@/lib/audit";
import { action, done, fail, zName, zOptText, zUuid } from "@/lib/action";
import { requireActiveUser } from "@/lib/auth";
import { createAppointment, findSlots, getTenantSettings, rescheduleAppointment, setAppointmentStatus } from "@/lib/booking";
import { normalizePhone } from "@/lib/phone";
import { limit } from "@/lib/rate-limit";
import { ReminderError, remindNow } from "@/lib/reminders";
import { formatTime, hhmmToMinutes, isValidDay, localDay, zonedToUtc } from "@/lib/time";

const zDay = z.string().refine(isValidDay, "Geçersiz tarih");

export const setStatusAction = action(
  {
    schema: z.object({
      id: zUuid,
      status: z.enum(["booked", "completed", "cancelled", "no_show"]),
    }),
  },
  async (user, d) => {
    await setAppointmentStatus(user.tenantId, user.userId, d.id, d.status);
    revalidatePath("/panel");
    return done("Güncellendi");
  },
);

export const createAppointmentAction = action(
  {
    schema: z.object({
      serviceId: zUuid,
      staffId: z.union([zUuid, z.literal("")]).transform((v) => v || undefined),
      day: zDay,
      time: z.string().refine((t) => hhmmToMinutes(t) !== null, "Geçersiz saat"),
      customerName: zName,
      customerPhone: z.string().trim().max(32),
      notes: zOptText(1000),
      strict: z.enum(["1", "0"]).default("1"),
    }),
  },
  async (user, d) => {
    const phone = normalizePhone(d.customerPhone);
    if (!phone) return fail("Telefon numarası geçersiz", { customerPhone: "Örnek: 0532 123 45 67" });
    const tz = await withTenant(user.tenantId, async (tx) => (await getTenantSettings(tx, user.tenantId)).timezone);
    const startsAt = zonedToUtc(d.day, hhmmToMinutes(d.time)!, tz);
    await createAppointment(user.tenantId, {
      serviceId: d.serviceId,
      staffId: d.staffId,
      startsAt,
      customerName: d.customerName,
      customerPhone: phone,
      notes: d.notes,
      source: "panel",
      createdBy: user.userId,
      // Panelden "calisma saati disi" randevuya izin verilebilir; cakisma kontrolu yine de veritabaninda.
      enforceHours: d.strict === "1",
    });
    revalidatePath("/panel");
    redirect(`/panel?gun=${d.day}`);
  },
);

export const rescheduleAction = action(
  {
    schema: z.object({
      id: zUuid,
      staffId: zUuid,
      day: zDay,
      time: z.string().refine((t) => hhmmToMinutes(t) !== null, "Yeni bir saat seçin"),
      strict: z.enum(["1", "0"]).default("1"),
    }),
  },
  async (user, d) => {
    const tz = await withTenant(user.tenantId, async (tx) => (await getTenantSettings(tx, user.tenantId)).timezone);
    await rescheduleAppointment(user.tenantId, d.id, {
      startsAt: zonedToUtc(d.day, hhmmToMinutes(d.time)!, tz),
      staffId: d.staffId,
      enforceHours: d.strict === "1",
      userId: user.userId,
      via: "panel",
    });
    revalidatePath("/panel");
    redirect(`/panel?gun=${d.day}`);
  },
);

/** Randevu formlari icin bos saatleri getirir (salt okunur). excludeId: saati degistirilen randevu. */
export async function getSlotsAction(input: { day: string; serviceId: string; staffId?: string; excludeId?: string }) {
  const user = await requireActiveUser();
  if (!(await limit("mutationPerUser", user.userId))) return { ok: false as const, error: "Çok fazla istek" };
  const p = z
    .object({ day: zDay, serviceId: zUuid, staffId: z.union([zUuid, z.literal("")]).optional(), excludeId: zUuid.optional() })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "Geçersiz seçim" };
  return withTenant(user.tenantId, async (tx) => {
    const t = await getTenantSettings(tx, user.tenantId);
    const slots = await findSlots(tx, user.tenantId, {
      day: p.data.day, serviceId: p.data.serviceId, staffId: p.data.staffId || undefined, excludeId: p.data.excludeId,
    });
    // Ayni saatte birden cok berber bossa tek saat goster
    const times = new Map<string, string>();
    for (const s of slots) {
      if (localDay(s.startsAt, t.timezone) !== p.data.day) continue;
      const hm = formatTime(s.startsAt, t.timezone);
      if (!times.has(hm)) times.set(hm, s.staffId);
    }
    return { ok: true as const, times: [...times.keys()] };
  });
}

/** Randevuyu yapay zeka ile simdi hatirlat (musteriyi arar) */
export const remindNowAction = action({ schema: z.object({ id: zUuid }) }, async (user, d) => {
  try {
    await remindNow(user.tenantId, user.userId, d.id);
  } catch (err) {
    if (err instanceof ReminderError) return fail(err.message);
    throw err;
  }
  revalidatePath("/panel");
  return done("Arama başlatıldı");
});

/** Berber WhatsApp'tan hatirlatma gonderdi: isaretle (otomatik SMS bu randevuya gitmez). */
export async function markWhatsAppSentAction(id: string) {
  const user = await requireActiveUser();
  if (!z.string().uuid().safeParse(id).success) return { ok: false as const };
  if (!(await limit("mutationPerUser", user.userId))) return { ok: false as const };
  await withTenant(user.tenantId, async (tx) => {
    await tx.update(appointments).set({ waRemindedAt: new Date() }).where(eq(appointments.id, id));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "reminder.whatsapp", entity: "appointment", entityId: id });
  });
  revalidatePath("/panel/hatirlatmalar");
  return { ok: true as const };
}

/** Google yorum istegi WhatsApp'ta acildi: randevuyu "yorum istendi" olarak isaretle */
export async function markReviewRequestedAction(id: string) {
  const user = await requireActiveUser();
  if (!z.string().uuid().safeParse(id).success) return { ok: false as const };
  if (!(await limit("mutationPerUser", user.userId))) return { ok: false as const };
  await withTenant(user.tenantId, async (tx) => {
    await tx.update(appointments).set({ reviewRequestedAt: new Date() }).where(and(eq(appointments.id, id), eq(appointments.status, "completed")));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "review.whatsapp", entity: "appointment", entityId: id });
  });
  revalidatePath("/panel/hatirlatmalar");
  return { ok: true as const };
}
