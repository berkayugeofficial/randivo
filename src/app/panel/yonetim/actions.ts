"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { services, staff, tenants, timeOff, users, workingHours } from "@/db/schema";
import { action, done, fail, zName, zOptText, zUuid } from "@/lib/action";
import { audit } from "@/lib/audit";
import { hashPassword, sha256 } from "@/lib/auth";
import { pgCode } from "@/lib/booking";
import { normalizePhone } from "@/lib/phone";
import { addDays, hhmmToMinutes, isValidDay, zonedToUtc } from "@/lib/time";

const PATH = "/panel/yonetim";
const zMoney = z
  .string()
  .trim()
  .regex(/^\d{1,6}([.,]\d{1,2})?$/, "Geçersiz tutar")
  .transform((v) => Math.round(parseFloat(v.replace(",", ".")) * 100));
const zInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

// ---------------- Salon ----------------
export const updateSalonAction = action(
  {
    owner: true,
    schema: z.object({
      name: z.string().trim().min(2).max(120),
      phoneNumber: z.string().trim().max(32).optional().default(""),
      slotStepMin: z.coerce.number().refine((v) => [5, 10, 15, 20, 30, 60].includes(v), "Geçersiz aralık"),
    }),
  },
  async (user, d) => {
    let phone: string | null = null;
    if (d.phoneNumber) {
      phone = normalizePhone(d.phoneNumber);
      if (!phone) return fail("Sanal numara geçersiz", { phoneNumber: "Örnek: +90 850 123 45 67" });
    }
    try {
      await withTenant(user.tenantId, async (tx) => {
        await tx.update(tenants).set({ name: d.name, phoneNumber: phone, slotStepMin: d.slotStepMin }).where(eq(tenants.id, user.tenantId));
        await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "tenant.update", entity: "tenant", entityId: user.tenantId });
      });
    } catch (err) {
      if (pgCode(err) === "23505") return fail("Bu numara başka bir salona kayıtlı.");
      throw err;
    }
    revalidatePath("/panel", "layout");
    return done("Salon bilgileri kaydedildi");
  },
);

// ---------------- Hizmetler ----------------
const serviceSchema = z.object({
  name: zName,
  durationMin: zInt(5, 480),
  price: zMoney,
});

export const addServiceAction = action({ owner: true, schema: serviceSchema }, async (user, d) => {
  await withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.insert(services)
      .values({ tenantId: user.tenantId, name: d.name, durationMin: d.durationMin, priceCents: d.price })
      .returning({ id: services.id });
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "service.create", entity: "service", entityId: row!.id });
  });
  revalidatePath(PATH);
  return done("Hizmet eklendi");
});

export const updateServiceAction = action(
  { owner: true, schema: serviceSchema.extend({ id: zUuid, active: z.enum(["1", "0"]) }) },
  async (user, d) => {
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(services)
        .set({ name: d.name, durationMin: d.durationMin, priceCents: d.price, active: d.active === "1" })
        .where(eq(services.id, d.id));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "service.update", entity: "service", entityId: d.id });
    });
    revalidatePath(PATH);
    return done("Kaydedildi");
  },
);

// ---------------- Berberler ----------------
export const addStaffAction = action({ owner: true, schema: z.object({ name: zName }) }, async (user, d) => {
  await withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.insert(staff).values({ tenantId: user.tenantId, name: d.name }).returning({ id: staff.id });
    // Varsayilan saatler: Pzt-Cmt 09:00-20:00
    await tx.insert(workingHours).values(
      [1, 2, 3, 4, 5, 6].map((w) => ({ tenantId: user.tenantId, staffId: row!.id, weekday: w, startMin: 540, endMin: 1200 })),
    );
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "staff.create", entity: "staff", entityId: row!.id });
  });
  revalidatePath(PATH);
  return done("Berber eklendi");
});

export const toggleStaffAction = action(
  { owner: true, schema: z.object({ id: zUuid, active: z.enum(["1", "0"]) }) },
  async (user, d) => {
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(staff).set({ active: d.active === "1" }).where(eq(staff.id, d.id));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "staff.toggle", entity: "staff", entityId: d.id, meta: { active: d.active } });
    });
    revalidatePath(PATH);
    return done("Güncellendi");
  },
);

const hhmm = z.string().refine((v) => hhmmToMinutes(v) !== null, "Geçersiz saat");
export const saveHoursAction = action(
  {
    owner: true,
    schema: z.object({
      staffId: zUuid,
      ...Object.fromEntries(
        [0, 1, 2, 3, 4, 5, 6].flatMap((w) => [
          [`open${w}`, z.literal("on").optional()],
          [`start${w}`, hhmm],
          [`end${w}`, hhmm],
        ]),
      ),
    }),
  },
  async (user, raw) => {
    const d = raw as Record<string, string | undefined> & { staffId: string };
    const rows: { tenantId: string; staffId: string; weekday: number; startMin: number; endMin: number }[] = [];
    for (let w = 0; w <= 6; w++) {
      if (d[`open${w}`] !== "on") continue;
      const s = hhmmToMinutes(d[`start${w}`]!)!;
      const e = hhmmToMinutes(d[`end${w}`]!)!;
      if (e <= s) return fail("Bitiş saati başlangıçtan sonra olmalı");
      rows.push({ tenantId: user.tenantId, staffId: d.staffId, weekday: w, startMin: s, endMin: e });
    }
    await withTenant(user.tenantId, async (tx) => {
      const [st] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, d.staffId));
      if (!st) throw new Error("berber yok");
      await tx.delete(workingHours).where(eq(workingHours.staffId, d.staffId));
      if (rows.length) await tx.insert(workingHours).values(rows);
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "hours.update", entity: "staff", entityId: d.staffId });
    });
    revalidatePath(PATH);
    return done("Çalışma saatleri kaydedildi");
  },
);

// ---------------- Kapali gunler ----------------
export const addTimeOffAction = action(
  {
    owner: true,
    schema: z.object({
      staffId: z.union([zUuid, z.literal("")]),
      fromDay: z.string().refine(isValidDay, "Geçersiz tarih"),
      toDay: z.string().refine(isValidDay, "Geçersiz tarih"),
      reason: zOptText(200),
    }),
  },
  async (user, d) => {
    if (d.toDay < d.fromDay) return fail("Bitiş tarihi başlangıçtan önce olamaz");
    await withTenant(user.tenantId, async (tx) => {
      const [t] = await tx.select({ tz: tenants.timezone }).from(tenants).where(eq(tenants.id, user.tenantId));
      await tx.insert(timeOff).values({
        tenantId: user.tenantId,
        staffId: d.staffId || null,
        startsAt: zonedToUtc(d.fromDay, 0, t!.tz),
        endsAt: zonedToUtc(addDays(d.toDay, 1), 0, t!.tz),
        reason: d.reason,
      });
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "timeoff.create", entity: "time_off" });
    });
    revalidatePath(PATH);
    return done("Kapalı gün eklendi");
  },
);

export const deleteTimeOffAction = action({ owner: true, schema: z.object({ id: zUuid }) }, async (user, d) => {
  await withTenant(user.tenantId, async (tx) => {
    await tx.delete(timeOff).where(eq(timeOff.id, d.id));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "timeoff.delete", entity: "time_off", entityId: d.id });
  });
  revalidatePath(PATH);
  return done("Silindi");
});

// ---------------- Sesli asistan ----------------
export const rotateVoiceKeyAction = action({ owner: true, schema: z.object({}) }, async (user) => {
  // Anahtar sadece bir kez gosterilir; veritabaninda SHA-256 ozeti saklanir
  const key = "bvk_" + randomBytes(32).toString("base64url");
  await withTenant(user.tenantId, async (tx) => {
    await tx.update(tenants).set({ voiceKeyHash: sha256(key) }).where(eq(tenants.id, user.tenantId));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "voice_key.rotate", entity: "tenant", entityId: user.tenantId });
  });
  revalidatePath(PATH);
  return done(`Yeni API anahtarı (yalnızca şimdi gösterilir, güvenli bir yere kaydedin): ${key}`);
});

export const revokeVoiceKeyAction = action({ owner: true, schema: z.object({}) }, async (user) => {
  await withTenant(user.tenantId, async (tx) => {
    await tx.update(tenants).set({ voiceKeyHash: null }).where(eq(tenants.id, user.tenantId));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "voice_key.revoke", entity: "tenant", entityId: user.tenantId });
  });
  revalidatePath(PATH);
  return done("Sesli asistan erişimi kapatıldı");
});

// ---------------- Ekip hesaplari ----------------
export const addUserAction = action(
  {
    owner: true,
    schema: z.object({
      name: zName,
      email: z.string().trim().toLowerCase().email("Geçersiz e-posta").max(200),
      password: z.string().min(10, "En az 10 karakter").max(200),
      role: z.enum(["staff", "owner"]),
    }),
  },
  async (user, d) => {
    const passwordHash = await hashPassword(d.password);
    try {
      await withTenant(user.tenantId, async (tx) => {
        const [row] = await tx.insert(users)
          .values({ tenantId: user.tenantId, name: d.name, email: d.email, passwordHash, role: d.role })
          .returning({ id: users.id });
        await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "user.create", entity: "user", entityId: row!.id, meta: { role: d.role } });
      });
    } catch (err) {
      if (pgCode(err) === "23505") return fail("Bu e-posta zaten kullanılıyor");
      throw err;
    }
    revalidatePath(PATH);
    return done("Hesap oluşturuldu. Şifreyi kişiye güvenli bir yoldan iletin.");
  },
);

export const removeUserAction = action({ owner: true, schema: z.object({ id: zUuid }) }, async (user, d) => {
  if (d.id === user.userId) return fail("Kendi hesabınızı silemezsiniz");
  await withTenant(user.tenantId, async (tx) => {
    await tx.delete(users).where(and(eq(users.id, d.id), eq(users.tenantId, user.tenantId)));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "user.delete", entity: "user", entityId: d.id });
  });
  revalidatePath(PATH);
  return done("Hesap silindi");
});
