import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import { db, withTenant, type Tx } from "@/db/client";
import { appointments, customers, services, staff, tenants, workingHours } from "@/db/schema";
import { openingHours } from "./salon-info";
import { limit } from "./rate-limit";
import { inOnlineWindow } from "./availability";
import { BookingError, createAppointment, findSlots, rescheduleAppointment, setAppointmentStatus } from "./booking";
import { sha256 } from "./auth";
import { audit } from "./audit";
import { appointmentIdFromToken } from "./booking-link";
import { SIGNED_TOKEN_RE } from "./booking-link-core";
import { addDays, formatTime, hhmmToMinutes, isValidDay, localDay, todayIn, zonedToUtc } from "./time";

/**
 * Musteriye acik online randevu. Giris yok; salon kisa adi (slug) ile bulunur ve sadece
 * salon online randevuyu actiysa calisir. Musteriye sadece hizmet, berber adi ve bos saat gosterilir.
 */

export type PublicTenant = {
  id: string; name: string; timezone: string; phoneNumber: string | null; minNoticeMin: number; maxDays: number;
  address: string | null; mapsUrl: string | null;
};

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
/** Musterinin randevuyu kendisi iptal edebilecegi son an: baslangictan bu kadar dakika once */
export const CANCEL_CUTOFF_MIN = 60;
/** Bir telefon numarasinin ayni salonda ayni anda en fazla kac aktif online randevusu olabilir */
export const MAX_ACTIVE_PER_PHONE = 3;

export async function findPublicTenant(slug: string): Promise<PublicTenant | null> {
  if (!SLUG_RE.test(slug)) return null;
  const rows = await db.execute<{
    id: string; name: string; timezone: string; phone_number: string | null; min_notice_min: number; max_days: number;
    address: string | null; maps_url: string | null;
  }>(sql`select * from public_find_tenant(${slug})`);
  const r = rows[0];
  return r
    ? {
      id: r.id, name: r.name, timezone: r.timezone, phoneNumber: r.phone_number, minNoticeMin: r.min_notice_min, maxDays: r.max_days,
      address: r.address, mapsUrl: r.maps_url,
    }
    : null;
}

/** Aktif berberlerin calisma saatleri (salonun acik oldugu saatleri gostermek icin) */
async function activeHours(tx: Tx) {
  return tx
    .select({ weekday: workingHours.weekday, startMin: workingHours.startMin, endMin: workingHours.endMin })
    .from(workingHours)
    .innerJoin(staff, eq(staff.id, workingHours.staffId))
    .where(eq(staff.active, true));
}

export async function publicCatalog(tenantId: string) {
  return withTenant(tenantId, async (tx) => ({
    services: await tx
      .select({ id: services.id, name: services.name, durationMin: services.durationMin, priceCents: services.priceCents })
      .from(services).where(eq(services.active, true)).orderBy(asc(services.name)),
    staff: await tx.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt)),
    hours: openingHours(await activeHours(tx)),
  }));
}

/** Bir gun icin musteriye gosterilecek bos saatler ("HH:MM") */
export async function publicTimes(t: PublicTenant, p: { day: string; serviceId: string; staffId?: string }, now = new Date()) {
  if (!isValidDay(p.day)) return [];
  const today = todayIn(t.timezone);
  return withTenant(t.id, async (tx) => {
    const slots = await findSlots(tx, t.id, { day: p.day, serviceId: p.serviceId, staffId: p.staffId, now });
    const times = new Set<string>();
    for (const s of slots) {
      if (localDay(s.startsAt, t.timezone) !== p.day) continue;
      if (!inOnlineWindow({ startsAt: s.startsAt, now, minNoticeMin: t.minNoticeMin, maxDays: t.maxDays, day: p.day, today })) continue;
      times.add(formatTime(s.startsAt, t.timezone));
    }
    return [...times];
  });
}

/** Online randevu olusturur. Donus: musterinin randevusunu yonetecegi gizli token. */
export async function publicBook(
  t: PublicTenant,
  input: { serviceId: string; staffId?: string; startsAt: Date; day: string; customerName: string; customerPhone: string; notes: string | null },
): Promise<string> {
  const now = new Date();
  if (!inOnlineWindow({ startsAt: input.startsAt, now, minNoticeMin: t.minNoticeMin, maxDays: t.maxDays, day: input.day, today: todayIn(t.timezone) })) {
    throw new BookingError("outside_hours", "Bu saat online randevuya açık değil, lütfen başka bir saat seçin");
  }
  const active = await withTenant(t.id, async (tx) => {
    const [r] = await tx
      .select({ n: count() })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(eq(customers.phone, input.customerPhone), eq(appointments.status, "booked"), gt(appointments.startsAt, now)));
    return r?.n ?? 0;
  });
  if (active >= MAX_ACTIVE_PER_PHONE) {
    throw new BookingError("slot_taken", "Bu numarayla zaten bekleyen randevularınız var. Değişiklik için salonu arayın");
  }
  const token = randomBytes(32).toString("base64url");
  await createAppointment(t.id, {
    serviceId: input.serviceId,
    staffId: input.staffId,
    startsAt: input.startsAt,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    notes: input.notes ? `Online: ${input.notes}` : "Online randevu",
    source: "web",
    enforceHours: true,
    manageTokenHash: sha256(token),
  });
  return token;
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export type ManagedBooking = {
  id: string; tenantId: string; salonName: string; salonSlug: string; salonPhone: string | null; timezone: string;
  startsAt: Date; endsAt: Date; status: "booked" | "completed" | "cancelled" | "no_show";
  serviceName: string; staffName: string; priceCents: number; canCancel: boolean; confirmed: boolean;
  /** Salon online randevu aliyor mu ("Yeni randevu al" sadece o zaman gosterilir) */
  onlineBooking: boolean;
  address: string | null; mapsUrl: string | null;
  /** Sadece sunucuda kullanilir (saat degistirme icin); sayfaya yazilmaz */
  serviceId: string; staffId: string; minNoticeMin: number; maxDays: number;
};

/** Token -> randevu + salon. Iki tur baglanti: online randevuda verilen rastgele token ve SMS/WhatsApp'taki imzali token. */
async function resolveToken(token: string): Promise<{ appointment_id: string; tenant_id: string } | undefined> {
  if (TOKEN_RE.test(token)) {
    return (await db.execute<{ appointment_id: string; tenant_id: string }>(sql`select * from public_find_booking(${sha256(token)})`))[0];
  }
  if (SIGNED_TOKEN_RE.test(token)) {
    const id = appointmentIdFromToken(token);
    if (!id) return undefined;
    return (await db.execute<{ appointment_id: string; tenant_id: string }>(sql`select * from public_find_appointment(${id}::uuid)`))[0];
  }
  return undefined;
}

export const isBookingToken = (t: string) => TOKEN_RE.test(t) || SIGNED_TOKEN_RE.test(t);

/** Yonetme baglantisindan randevu. Musterinin adi/telefonu bilerek dondurulmez (baglanti baskasina gecebilir). */
export async function findManagedBooking(token: string, now = new Date()): Promise<ManagedBooking | null> {
  const ref = await resolveToken(token);
  if (!ref) return null;
  return withTenant(ref.tenant_id, async (tx) => {
    const [r] = await tx
      .select({
        id: appointments.id, startsAt: appointments.startsAt, endsAt: appointments.endsAt, status: appointments.status,
        priceCents: appointments.priceCents, serviceName: services.name, staffName: staff.name,
        salonName: tenants.name, salonSlug: tenants.slug, salonPhone: tenants.phoneNumber, timezone: tenants.timezone,
        confirmedAt: appointments.confirmedAt, onlineBooking: tenants.onlineBookingEnabled,
        address: tenants.address, mapsUrl: tenants.mapsUrl,
        serviceId: appointments.serviceId, staffId: appointments.staffId,
        minNoticeMin: tenants.onlineMinNoticeMin, maxDays: tenants.onlineMaxDays,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .innerJoin(tenants, eq(tenants.id, appointments.tenantId))
      .where(eq(appointments.id, ref.appointment_id));
    if (!r) return null;
    const { confirmedAt, ...rest } = r;
    return {
      ...rest, tenantId: ref.tenant_id, confirmed: !!confirmedAt,
      canCancel: r.status === "booked" && r.startsAt.getTime() - now.getTime() > CANCEL_CUTOFF_MIN * 60_000,
    };
  });
}

/** Musteri "Gelecegim" dedi: takvimde "Onayladi" olarak gorunur. */
export async function confirmManagedBooking(token: string) {
  const b = await findManagedBooking(token);
  if (!b) throw new BookingError("not_found", "Randevu bulunamadı");
  if (b.status !== "booked" || b.startsAt.getTime() < Date.now()) throw new BookingError("in_past", "Bu randevu artık onaylanamaz");
  if (b.confirmed) return b;
  await withTenant(b.tenantId, async (tx) => {
    await tx.update(appointments).set({ confirmedAt: new Date(), reminderStatus: "confirmed" }).where(eq(appointments.id, b.id));
    await audit(tx, { tenantId: b.tenantId, action: "appointment.confirm", entity: "appointment", entityId: b.id, meta: { via: "link" } });
  });
  return b;
}

/** Musterinin yeni saat secebilecegi gunler (bugunden itibaren salonun online sinirina kadar) */
export function rescheduleDays(b: ManagedBooking): string[] {
  const today = todayIn(b.timezone);
  return Array.from({ length: Math.max(1, b.maxDays) }, (_, i) => addDays(today, i));
}

/** Saat degistirme icin bos saatler: ayni hizmet, ayni berber; randevunun kendi saati bos sayilir. */
export async function managedTimes(b: ManagedBooking, day: string, now = new Date()): Promise<string[]> {
  if (!isValidDay(day)) return [];
  const today = todayIn(b.timezone);
  return withTenant(b.tenantId, async (tx) => {
    const slots = await findSlots(tx, b.tenantId, { day, serviceId: b.serviceId, staffId: b.staffId, now, excludeId: b.id });
    const times = new Set<string>();
    for (const s of slots) {
      if (localDay(s.startsAt, b.timezone) !== day) continue;
      if (s.startsAt.getTime() === b.startsAt.getTime()) continue; // ayni saat
      if (!inOnlineWindow({ startsAt: s.startsAt, now, minNoticeMin: b.minNoticeMin, maxDays: b.maxDays, day, today })) continue;
      times.add(formatTime(s.startsAt, b.timezone));
    }
    return [...times];
  });
}

/** Musteri randevusunun saatini kendisi degistirir (iptal ile ayni sure sinirina tabi). */
export async function rescheduleManagedBooking(token: string, day: string, time: string) {
  const b = await findManagedBooking(token);
  if (!b) throw new BookingError("not_found", "Randevu bulunamadı");
  if (!b.canCancel) {
    throw new BookingError("in_past", `Randevuya ${CANCEL_CUTOFF_MIN} dakikadan az kaldığı için saat değiştirilemiyor. Lütfen salonu arayın`);
  }
  const mins = hhmmToMinutes(time);
  if (!isValidDay(day) || mins === null) throw new BookingError("not_found", "Geçersiz saat");
  const startsAt = zonedToUtc(day, mins, b.timezone);
  if (!inOnlineWindow({ startsAt, now: new Date(), minNoticeMin: b.minNoticeMin, maxDays: b.maxDays, day, today: todayIn(b.timezone) })) {
    throw new BookingError("outside_hours", "Bu saat artık uygun değil, lütfen başka bir saat seçin");
  }
  if (!(await limit("publicReschedulePerBooking", b.id))) {
    throw new BookingError("in_past", "Bu randevunun saati bugün çok kez değiştirildi. Lütfen salonu arayın");
  }
  await rescheduleAppointment(b.tenantId, b.id, { startsAt, enforceHours: true, userId: null, via: "web" });
  return b;
}

export async function cancelManagedBooking(token: string) {
  const b = await findManagedBooking(token);
  if (!b) throw new BookingError("not_found", "Randevu bulunamadı");
  if (b.status === "cancelled") return b;
  if (!b.canCancel) {
    throw new BookingError("in_past", `Randevuya ${CANCEL_CUTOFF_MIN} dakikadan az kaldığı için online iptal edilemiyor. Lütfen salonu arayın`);
  }
  await setAppointmentStatus(b.tenantId, null, b.id, "cancelled", "web");
  return b;
}
