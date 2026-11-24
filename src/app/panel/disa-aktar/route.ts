import { asc, desc, eq } from "drizzle-orm";
import * as XLSX from "xlsx";
import { withTenant } from "@/db/client";
import { appointments, customers, services, staff } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { limit } from "@/lib/rate-limit";
import { formatTime, localDay } from "@/lib/time";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { booked: "Bekliyor", completed: "Tamamlandı", cancelled: "İptal", no_show: "Gelmedi" };
const SOURCE: Record<string, string> = { panel: "Panel", web: "Online", voice: "Telefon asistanı" };

/**
 * Salon verisini Excel olarak indirir (sadece salon sahibi). KVKK veri tasinabilirligi ve
 * salonun kendi kaydini tutabilmesi icin. Her indirme denetim kaydina yazilir.
 * Excel formul enjeksiyonuna karsi =,+,-,@ ile baslayan hucreler metin olarak isaretlenir.
 */
export async function GET() {
  const user = await getSession();
  if (!user || user.role !== "owner") return new Response("Yetkisiz", { status: 403 });
  if (!(await limit("importPerUser", user.userId))) return new Response("Çok fazla istek", { status: 429 });

  const tz = user.timezone;
  const { custRows, apptRows } = await withTenant(user.tenantId, async (tx) => {
    const custRows = await tx
      .select({ name: customers.name, phone: customers.phone, notes: customers.notes, optOut: customers.reminderOptOut, createdAt: customers.createdAt })
      .from(customers)
      .orderBy(asc(customers.name));
    const apptRows = await tx
      .select({
        startsAt: appointments.startsAt, status: appointments.status, source: appointments.source, price: appointments.priceCents,
        notes: appointments.notes, customer: customers.name, phone: customers.phone, service: services.name, staff: staff.name,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .orderBy(desc(appointments.startsAt));
    await audit(tx, { tenantId: user.tenantId, userId: user.userId, action: "export", entity: "tenant", meta: { customers: custRows.length, appointments: apptRows.length } });
    return { custRows, apptRows };
  });

  const safe = (v: string | null) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? "");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(custRows.map((c) => ({
      "Ad Soyad": safe(c.name), Telefon: c.phone, Not: safe(c.notes), "Hatırlatma istemiyor": c.optOut ? "Evet" : "",
      "Kayıt tarihi": localDay(c.createdAt, tz),
    })), { header: ["Ad Soyad", "Telefon", "Not", "Hatırlatma istemiyor", "Kayıt tarihi"] }),
    "Müşteriler",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(apptRows.map((a) => ({
      Tarih: localDay(a.startsAt, tz), Saat: formatTime(a.startsAt, tz), Müşteri: safe(a.customer), Telefon: a.phone,
      Hizmet: safe(a.service), Berber: safe(a.staff), Durum: STATUS[a.status] ?? a.status, Kaynak: SOURCE[a.source] ?? a.source,
      "Ücret (TL)": a.price / 100, Not: safe(a.notes),
    })), { header: ["Tarih", "Saat", "Müşteri", "Telefon", "Hizmet", "Berber", "Durum", "Kaynak", "Ücret (TL)", "Not"] }),
    "Randevular",
  );
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const name = `randevu-verileri-${localDay(new Date(), tz)}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
