"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, blockedPhones, customers, services, staff, staffServiceShares, tenants, timeOff, users, workingHours } from "@/db/schema";
import { action, done, fail, zName, zOptText, zPassword, zUuid } from "@/lib/action";
import { audit } from "@/lib/audit";
import { hashPassword, sha256 } from "@/lib/auth";
import { BookingError, pgCode } from "@/lib/booking";
import { encryptSecret } from "@/lib/crypto";
import { env } from "@/lib/env";
import { sendEmailVerification } from "@/lib/email-verification";
import { maskPhone, normalizePhone } from "@/lib/phone";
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
      address: z.string().trim().max(300, "Adres çok uzun").optional().transform((v) => v?.replace(/\s+/g, " ") || null),
      mapsUrl: z
        .string()
        .trim()
        .max(500, "Bağlantı çok uzun")
        .refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "Bağlantı https:// ile başlamalı")
        .optional()
        .transform((v) => v || null),
      googleReviewUrl: z
        .string()
        .trim()
        .max(500, "Bağlantı çok uzun")
        .refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "Bağlantı https:// ile başlamalı")
        .optional()
        .transform((v) => v || null),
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
        await tx.update(tenants)
          .set({ name: d.name, phoneNumber: phone, slotStepMin: d.slotStepMin, address: d.address, mapsUrl: d.mapsUrl, googleReviewUrl: d.googleReviewUrl })
          .where(eq(tenants.id, user.tenantId));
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
    const upcoming = await withTenant(user.tenantId, async (tx) => {
      await tx.update(staff).set({ active: d.active === "1" }).where(eq(staff.id, d.id));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "staff.toggle", entity: "staff", entityId: d.id, meta: { active: d.active } });
      if (d.active === "1") return 0;
      const [r] = await tx.select({ n: count() }).from(appointments)
        .where(and(eq(appointments.staffId, d.id), eq(appointments.status, "booked"), gt(appointments.startsAt, new Date())));
      return r?.n ?? 0;
    });
    revalidatePath(PATH);
    return upcoming
      ? done(`Berber pasif yapıldı. Dikkat: ${upcoming} bekleyen randevusu var; takvimden başka berbere alın veya iptal edin.`)
      : done("Güncellendi");
  },
);

const zPct = z.string().trim().regex(/^(\d{1,3})?$/, "0 ile 100 arasında bir sayı girin").refine((v) => v === "" || Number(v) <= 100, "0 ile 100 arasında bir sayı girin");

/**
 * Berberin kazanc payi: varsayilan yuzde + istege bagli hizmete ozel yuzdeler (alan adi "s_<hizmetId>").
 * Bos birakilan hizmet varsayilan payi kullanir.
 */
export const saveCommissionAction = action(
  { owner: true, schema: z.object({ id: zUuid, pct: zPct }).catchall(z.string()) },
  async (user, d) => {
    const pct = d.pct === "" ? null : Number(d.pct);
    const overrides: { serviceId: string; pct: number }[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (!k.startsWith("s_")) continue;
      const serviceId = k.slice(2);
      if (!zUuid.safeParse(serviceId).success) continue;
      const val = String(v).trim();
      if (val === "") continue;
      if (!/^\d{1,3}$/.test(val) || Number(val) > 100) return fail("Hizmet payları 0 ile 100 arasında olmalı");
      overrides.push({ serviceId, pct: Number(val) });
    }
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(staff).set({ commissionPct: pct }).where(eq(staff.id, d.id));
      await tx.delete(staffServiceShares).where(eq(staffServiceShares.staffId, d.id));
      if (overrides.length) {
        await tx.insert(staffServiceShares).values(overrides.map((o) => ({ tenantId: user.tenantId, staffId: d.id, serviceId: o.serviceId, pct: o.pct })));
      }
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "staff.commission", entity: "staff", entityId: d.id, meta: { pct, overrides: overrides.length } });
    });
    revalidatePath(PATH);
    revalidatePath("/panel/kazanc");
    return done(pct === null && !overrides.length ? "Kazanç payı kaldırıldı" : "Kazanç payı kaydedildi");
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
    const existing = await withTenant(user.tenantId, async (tx) => {
      const [t] = await tx.select({ tz: tenants.timezone }).from(tenants).where(eq(tenants.id, user.tenantId));
      const startsAt = zonedToUtc(d.fromDay, 0, t!.tz);
      const endsAt = zonedToUtc(addDays(d.toDay, 1), 0, t!.tz);
      await tx.insert(timeOff).values({ tenantId: user.tenantId, staffId: d.staffId || null, startsAt, endsAt, reason: d.reason });
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "timeoff.create", entity: "time_off" });
      // Bu araliktaki bekleyen randevular kendiliginden iptal edilmez: sahibe haber ver
      const [r] = await tx
        .select({ n: count() })
        .from(appointments)
        .where(and(
          eq(appointments.status, "booked"), lt(appointments.startsAt, endsAt), gt(appointments.endsAt, startsAt),
          d.staffId ? eq(appointments.staffId, d.staffId) : undefined,
        ));
      return r?.n ?? 0;
    });
    revalidatePath(PATH);
    return existing
      ? done(`Kapalı gün eklendi. Dikkat: bu tarihlerde ${existing} bekleyen randevu var; takvimden müşterileri arayıp saatini değiştirin veya iptal edin.`)
      : done("Kapalı gün eklendi");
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

// ---------------- Engellenen numaralar ----------------
export const addBlockedPhoneAction = action(
  { owner: true, schema: z.object({ phone: z.string().trim().max(32), note: zOptText(200) }) },
  async (user, d) => {
    const phone = normalizePhone(d.phone);
    if (!phone) return fail("Telefon numarası geçersiz", { phone: "Örnek: (532) 123 45 67" });
    const upcoming = await withTenant(user.tenantId, async (tx) => {
      await tx
        .insert(blockedPhones)
        .values({ tenantId: user.tenantId, phone, note: d.note, createdBy: user.userId })
        .onConflictDoUpdate({ target: [blockedPhones.tenantId, blockedPhones.phone], set: { note: d.note } });
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "blocked.add", entity: "blocked_phone", meta: { phone: maskPhone(phone) } });
      // Engel yeni randevulari durdurur; mevcut bekleyen randevular kendiliginden iptal edilmez
      const [r] = await tx
        .select({ n: count() })
        .from(appointments)
        .innerJoin(customers, eq(customers.id, appointments.customerId))
        .where(and(eq(customers.phone, phone), eq(appointments.status, "booked"), gt(appointments.startsAt, new Date())));
      return r?.n ?? 0;
    });
    revalidatePath(PATH);
    return upcoming
      ? done(`Numara engellendi. Dikkat: bu numaranın ${upcoming} bekleyen randevusu var; isterseniz takvimden iptal edin.`)
      : done("Numara engellendi");
  },
);

export const removeBlockedPhoneAction = action(
  { owner: true, schema: z.object({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/) }) },
  async (user, d) => {
    await withTenant(user.tenantId, async (tx) => {
      await tx.delete(blockedPhones).where(eq(blockedPhones.phone, d.phone));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "blocked.remove", entity: "blocked_phone", meta: { phone: maskPhone(d.phone) } });
    });
    revalidatePath(PATH);
    return done("Engel kaldırıldı");
  },
);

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
      password: zPassword,
      role: z.enum(["staff", "owner"]),
    }),
  },
  async (user, d) => {
    const passwordHash = await hashPassword(d.password);
    let newId: string;
    try {
      newId = await withTenant(user.tenantId, async (tx) => {
        const [row] = await tx.insert(users)
          .values({ tenantId: user.tenantId, name: d.name, email: d.email, passwordHash, role: d.role })
          .returning({ id: users.id });
        await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "user.create", entity: "user", entityId: row!.id, meta: { role: d.role } });
        return row!.id;
      });
    } catch (err) {
      if (pgCode(err) === "23505") return fail("Bu e-posta zaten kullanılıyor");
      throw err;
    }
    await sendEmailVerification(newId).catch((err) => console.error("dogrulama e-postasi", (err as Error).message));
    revalidatePath(PATH);
    return done("Hesap oluşturuldu. Şifreyi kişiye güvenli bir yoldan iletin; ilk girişte Hesabım'dan kendi şifresini belirlemesini isteyin.");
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

// ---------------- Online randevu sayfasi ----------------
export const saveOnlineBookingAction = action(
  {
    owner: true,
    schema: z.object({
      enabled: z.literal("on").optional(),
      minNotice: z.coerce.number().int().refine((v) => [0, 30, 60, 120, 240, 720, 1440].includes(v), "Geçersiz süre"),
      maxDays: z.coerce.number().int().refine((v) => [7, 14, 21, 30, 60].includes(v), "Geçersiz süre"),
    }),
  },
  async (user, d) => {
    const enabled = d.enabled === "on";
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(tenants)
        .set({ onlineBookingEnabled: enabled, onlineMinNoticeMin: d.minNotice, onlineMaxDays: d.maxDays })
        .where(eq(tenants.id, user.tenantId));
      await audit(tx, {
        tenantId: user.tenantId, userId: user.userId, action: "online_booking.settings", entity: "tenant", entityId: user.tenantId,
        meta: { enabled, minNotice: d.minNotice, maxDays: d.maxDays },
      });
    });
    revalidatePath(PATH);
    return done(enabled ? "Online randevu açıldı" : "Online randevu kapatıldı");
  },
);

// ---------------- Randevu hatirlatma: SMS ----------------
export const saveSmsSettingsAction = action(
  {
    owner: true,
    schema: z.object({
      smsEnabled: z.literal("on").optional(),
      hoursBefore: z.coerce.number().int().refine((v) => [2, 3, 4, 6, 12, 24, 48].includes(v), "Geçersiz süre"),
      windowStart: z.string().refine((v) => hhmmToMinutes(v) !== null, "Geçersiz saat"),
      windowEnd: z.string().refine((v) => hhmmToMinutes(v) !== null, "Geçersiz saat"),
    }),
  },
  async (user, d) => {
    const ws = hhmmToMinutes(d.windowStart)!;
    const we = hhmmToMinutes(d.windowEnd)!;
    if (we <= ws) return fail("Gönderim saatlerinin bitişi başlangıçtan sonra olmalı");
    const enabled = d.smsEnabled === "on";
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(tenants).set({
        smsReminderEnabled: enabled, reminderHoursBefore: d.hoursBefore, reminderWindowStartMin: ws, reminderWindowEndMin: we,
      }).where(eq(tenants.id, user.tenantId));
      await audit(tx, {
        tenantId: user.tenantId, userId: user.userId, action: "reminder.sms_settings", entity: "tenant", entityId: user.tenantId,
        meta: { enabled, hoursBefore: d.hoursBefore },
      });
    });
    revalidatePath(PATH);
    return done(enabled ? "SMS hatırlatma açıldı" : "SMS hatırlatma kapatıldı");
  },
);

// ---------------- Randevu hatirlatma (giden AI aramasi) ----------------
export const saveReminderSettingsAction = action(
  {
    owner: true,
    schema: z.object({
      enabled: z.literal("on").optional(),
      hoursBefore: z.coerce.number().int().refine((v) => [2, 3, 4, 6, 12, 24, 48].includes(v), "Geçersiz süre"),
      windowStart: z.string().refine((v) => hhmmToMinutes(v) !== null, "Geçersiz saat"),
      windowEnd: z.string().refine((v) => hhmmToMinutes(v) !== null, "Geçersiz saat"),
      assistantId: z.string().trim().max(100).regex(/^[A-Za-z0-9_-]*$/, "Geçersiz kimlik").optional().default(""),
      phoneNumberId: z.string().trim().max(100).regex(/^[A-Za-z0-9_-]*$/, "Geçersiz kimlik").optional().default(""),
      // Bos birakilirsa mevcut anahtar korunur
      apiKey: z.string().trim().max(200).regex(/^[\x21-\x7e]*$/, "Geçersiz anahtar").optional().default(""),
      clearKey: z.literal("on").optional(),
    }),
  },
  async (user, d) => {
    const ws = hhmmToMinutes(d.windowStart)!;
    const we = hhmmToMinutes(d.windowEnd)!;
    if (we <= ws) return fail("Arama saatlerinin bitişi başlangıçtan sonra olmalı");
    if (d.apiKey && !env().APP_ENCRYPTION_KEY) return fail("Sunucuda APP_ENCRYPTION_KEY tanımlı değil (npm run setup)");
    await withTenant(user.tenantId, async (tx) => {
      const [t] = await tx.select({ key: tenants.outboundApiKeyEnc }).from(tenants).where(eq(tenants.id, user.tenantId));
      const keyEnc = d.clearKey ? null : d.apiKey ? encryptSecret(d.apiKey) : (t?.key ?? null);
      const enabled = d.enabled === "on";
      if (enabled && (!keyEnc || !d.assistantId || !d.phoneNumberId)) {
        throw new BookingError("not_found", "Hatırlatmayı açmak için API anahtarı, asistan kimliği ve numara kimliği gerekli");
      }
      await tx.update(tenants).set({
        reminderEnabled: enabled,
        reminderHoursBefore: d.hoursBefore,
        reminderWindowStartMin: ws,
        reminderWindowEndMin: we,
        outboundApiKeyEnc: keyEnc,
        outboundAssistantId: d.assistantId || null,
        outboundPhoneNumberId: d.phoneNumberId || null,
      }).where(eq(tenants.id, user.tenantId));
      await audit(tx, {
        tenantId: user.tenantId, userId: user.userId, action: "reminder.settings", entity: "tenant", entityId: user.tenantId,
        meta: { enabled, hoursBefore: d.hoursBefore, keyChanged: !!d.apiKey || !!d.clearKey },
      });
    });
    revalidatePath(PATH);
    return done("Hatırlatma ayarları kaydedildi");
  },
);
