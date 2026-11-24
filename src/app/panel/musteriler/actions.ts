"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, blockedPhones, customers } from "@/db/schema";
import { action, done, fail, zName, zOptText, zUuid } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireActiveOwner, requireActiveUser } from "@/lib/auth";
import { pgCode } from "@/lib/booking";
import { normalizePhone } from "@/lib/phone";
import { limit } from "@/lib/rate-limit";

const PATH = "/panel/musteriler";
const MAX_BATCH = 1000;

/* ---------------- Ice aktarma ---------------- */

/** Onizleme icin: bu numaralardan hangileri zaten kayitli? (sadece sahip) */
export async function checkExistingAction(phones: string[]): Promise<{ ok: true; existing: Record<string, string> } | { ok: false; error: string }> {
  const user = await requireActiveOwner();
  if (!(await limit("importPerUser", user.userId))) return { ok: false, error: "Çok fazla istek. Biraz sonra tekrar deneyin." };
  const p = z.array(z.string().regex(/^\+[1-9]\d{7,14}$/)).max(25_000).safeParse(phones);
  if (!p.success) return { ok: false, error: "Geçersiz liste" };
  const existing: Record<string, string> = {};
  await withTenant(user.tenantId, async (tx) => {
    for (let i = 0; i < p.data.length; i += 5000) {
      const chunk = p.data.slice(i, i + 5000);
      const rows = await tx.select({ phone: customers.phone, name: customers.name }).from(customers).where(inArray(customers.phone, chunk));
      for (const r of rows) existing[r.phone] = r.name;
    }
  });
  return { ok: true, existing };
}

const importSchema = z.object({
  rows: z.array(z.object({ name: z.string().trim().min(1).max(120), phone: z.string().max(32) })).min(1).max(MAX_BATCH),
  updateNames: z.boolean(),
  final: z.boolean().default(false),
  totals: z.object({ inserted: z.number().int(), updated: z.number().int() }).optional(),
});

/**
 * Musteri satirlarini kaydeder (istemci 1000'lik parcalar halinde gonderir).
 * Numaralar sunucuda tekrar dogrulanir/normallestirilir; istemciye guvenilmez.
 */
export async function importCustomersAction(input: z.input<typeof importSchema>) {
  const user = await requireActiveOwner();
  if (!(await limit("importPerUser", user.userId))) return { ok: false as const, error: "Çok fazla istek. Biraz sonra tekrar deneyin." };
  const p = importSchema.safeParse(input);
  if (!p.success) return { ok: false as const, error: "Liste doğrulanamadı." };

  const byPhone = new Map<string, string>();
  let invalid = 0;
  for (const r of p.data.rows) {
    const phone = normalizePhone(r.phone);
    if (!phone) { invalid++; continue; }
    if (!byPhone.has(phone)) byPhone.set(phone, r.name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim());
  }
  const values = [...byPhone].map(([phone, name]) => ({ tenantId: user.tenantId, phone, name }));
  let inserted = 0;
  let updated = 0;
  await withTenant(user.tenantId, async (tx) => {
    for (let i = 0; i < values.length; i += 500) {
      const res = await tx
        .insert(customers)
        .values(values.slice(i, i + 500))
        .onConflictDoUpdate({
          target: [customers.tenantId, customers.phone],
          set: { name: sql`excluded.name` },
          // Isim guncellenmeyecekse mevcut kayda hic dokunma; guncellenecekse sadece farkliysa
          setWhere: p.data.updateNames ? sql`${customers.name} is distinct from excluded.name` : sql`false`,
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      for (const r of res) r.inserted ? inserted++ : updated++;
    }
    if (p.data.final) {
      const t = { inserted: inserted + (p.data.totals?.inserted ?? 0), updated: updated + (p.data.totals?.updated ?? 0) };
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "customer.import", entity: "customer", meta: t });
    }
  });
  if (p.data.final) revalidatePath(PATH);
  return { ok: true as const, inserted, updated, skipped: values.length - inserted - updated, invalid };
}

/* ---------------- Tekil musteri ---------------- */

const customerSchema = z.object({
  name: zName,
  phone: z.string().trim().min(1, "Zorunlu").max(32),
  notes: zOptText(1000),
});

export const createCustomerAction = action({ schema: customerSchema }, async (user, d) => {
  const phone = normalizePhone(d.phone);
  if (!phone) return fail("Telefon numarası geçersiz", { phone: "Örnek: 0532 123 45 67" });
  let id: string | undefined;
  try {
    id = await withTenant(user.tenantId, async (tx) => {
      const [row] = await tx.insert(customers).values({ tenantId: user.tenantId, name: d.name, phone, notes: d.notes }).returning({ id: customers.id });
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "customer.create", entity: "customer", entityId: row!.id });
      return row!.id;
    });
  } catch (err) {
    if (pgCode(err) === "23505") return fail("Bu numara başka bir müşteriye kayıtlı.");
    throw err;
  }
  revalidatePath(PATH);
  redirect(`${PATH}/${id}`);
});

export const updateCustomerAction = action({ schema: customerSchema.extend({ id: zUuid }) }, async (user, d) => {
  const phone = normalizePhone(d.phone);
  if (!phone) return fail("Telefon numarası geçersiz", { phone: "Örnek: 0532 123 45 67" });
  try {
    await withTenant(user.tenantId, async (tx) => {
      const res = await tx.update(customers).set({ name: d.name, phone, notes: d.notes }).where(eq(customers.id, d.id)).returning({ id: customers.id });
      if (!res.length) throw new Error("bulunamadi");
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "customer.update", entity: "customer", entityId: d.id });
    });
  } catch (err) {
    if (pgCode(err) === "23505") return fail("Bu numara başka bir müşteriye kayıtlı.");
    throw err;
  }
  revalidatePath(PATH);
  return done("Müşteri bilgileri kaydedildi");
});

/**
 * Silme (KVKK silme talebi): randevu gecmisi yoksa kayit silinir;
 * varsa kisisel veriler anonimlestirilir, kazanc raporlari bozulmaz.
 */
export const deleteCustomerAction = action({ owner: true, schema: z.object({ id: zUuid }) }, async (user, d) => {
  await withTenant(user.tenantId, async (tx) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(appointments)
      .where(eq(appointments.customerId, d.id));
    if (n === 0) {
      await tx.delete(customers).where(eq(customers.id, d.id));
    } else {
      // Benzersiz, gecerli formatta ama gercek olmayan numara (+000 araligi kullanilmaz; +99 atanmamis ulke kodu)
      const anon = "+99" + String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
      await tx.update(customers).set({ name: "Silinmiş müşteri", phone: anon, notes: null, reminderOptOut: true }).where(eq(customers.id, d.id));
      // Bekleyen randevular iptal edilir: kisisi silinmis randevu takvimde kalmasin, saat bosa ciksin
      await tx.update(appointments).set({ status: "cancelled" }).where(and(eq(appointments.customerId, d.id), eq(appointments.status, "booked")));
      await tx.update(appointments).set({ notes: null }).where(eq(appointments.customerId, d.id));
    }
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: n ? "customer.anonymize" : "customer.delete", entity: "customer", entityId: d.id });
  });
  revalidatePath(PATH);
  redirect(PATH);
});

/** Yeni randevu formunda: numara kayitliysa ismini getir */
export async function lookupCustomerAction(rawPhone: string): Promise<{ name: string; phone: string } | null> {
  const user = await requireActiveUser();
  if (typeof rawPhone !== "string" || rawPhone.length > 32) return null;
  if (!(await limit("mutationPerUser", user.userId))) return null;
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const [row] = await withTenant(user.tenantId, (tx) =>
    tx.select({ name: customers.name, phone: customers.phone }).from(customers).where(eq(customers.phone, phone)),
  );
  return row ?? null;
}

/** Panelden randevu verirken uyari icin: numara bu salonda engelli mi (sebebiyle) */
export async function blockedInfoAction(rawPhone: string): Promise<{ note: string | null } | null> {
  const user = await requireActiveUser();
  if (typeof rawPhone !== "string" || rawPhone.length > 32) return null;
  if (!(await limit("mutationPerUser", user.userId))) return null;
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const [row] = await withTenant(user.tenantId, (tx) =>
    tx.select({ note: blockedPhones.note }).from(blockedPhones).where(eq(blockedPhones.phone, phone)),
  );
  return row ?? null;
}

/** Turkce karakterleri ve buyuk/kucuk harfi yok sayarak arama icin sadelestirir (Şükrü -> sukru) */
const TR_FROM = "ÇĞİIÖŞÜçğıöşüÂâÎîÛû";
const TR_TO = "cgiiosucgiosuaaiiuu";
function foldTr(s: string): string {
  let out = "";
  for (const ch of s) {
    const i = TR_FROM.indexOf(ch);
    out += i >= 0 ? TR_TO[i] : ch;
  }
  return out.toLowerCase();
}

export type CustomerHit = { id: string; name: string; phone: string };

/**
 * Yeni randevu formu icin musteri arama: isim (Turkce karakter duyarsiz) ya da telefon numarasinin bir kismi.
 * Ismi aranan kelimeyle baslayanlar once gelir. En fazla 8 sonuc.
 */
export async function searchCustomersAction(raw: string): Promise<CustomerHit[]> {
  const user = await requireActiveUser();
  if (typeof raw !== "string") return [];
  const q = raw.trim().slice(0, 60);
  const digits = q.replace(/\D/g, "").replace(/^0/, "");
  const isPhone = /^[\d\s+()-]+$/.test(q);
  if (isPhone ? digits.length < 3 : q.length < 2) return [];
  if (!(await limit("mutationPerUser", user.userId))) return [];

  // LIKE ozel karakterlerini kacir (kullanici girdisi kalip olarak yorumlanmasin)
  const folded = foldTr(q).replace(/[\\%_]/g, (c) => "\\" + c);
  const nameExpr = sql`lower(translate(${customers.name}, ${TR_FROM}, ${TR_TO}))`;
  return withTenant(user.tenantId, (tx) =>
    tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone })
      .from(customers)
      .where(and(
        sql`${customers.phone} not like '+99%'`, // KVKK ile anonimlestirilmis kayitlar
        isPhone ? sql`${customers.phone} like ${"%" + digits + "%"}` : sql`${nameExpr} like ${"%" + folded + "%"}`,
      ))
      .orderBy(
        isPhone ? customers.phone : sql`case when ${nameExpr} like ${folded + "%"} then 0 when ${nameExpr} like ${"% " + folded + "%"} then 1 else 2 end`,
        customers.name,
      )
      .limit(8),
  );
}

/** Musteri hatirlatma aramasi istemiyorsa (veya tekrar istiyorsa) */
export const setReminderOptOutAction = action(
  { schema: z.object({ id: zUuid, optOut: z.enum(["1", "0"]) }) },
  async (user, d) => {
    await withTenant(user.tenantId, async (tx) => {
      await tx.update(customers).set({ reminderOptOut: d.optOut === "1" }).where(eq(customers.id, d.id));
      await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "customer.reminder_opt_out", entity: "customer", entityId: d.id, meta: { optOut: d.optOut } });
    });
    revalidatePath(`${PATH}/${d.id}`);
    return done(d.optOut === "1" ? "Bu müşteriye artık otomatik hatırlatma gönderilmeyecek" : "Otomatik hatırlatma tekrar açıldı");
  },
);
