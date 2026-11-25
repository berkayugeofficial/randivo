import Link from "next/link";
import clsx from "clsx";
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { BellRing, CalendarX2, CheckCheck, MessageSquareText, MessageCircle, Star } from "lucide-react";
import { withTenant } from "@/db/client";
import { appointments, customers, services, staff, tenants } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { bookingLink } from "@/lib/booking-link";
import { addDays, formatDayLong, formatTime, isValidDay, todayIn, zonedToUtc } from "@/lib/time";
import { reminderMessage, reviewMessage, waLink } from "@/lib/whatsapp";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { WaReminderButton } from "@/components/wa-reminder-button";
import { ReviewRequestButton } from "@/components/review-request-button";

export const metadata = { title: "Hatırlatmalar" };

/**
 * Ucretsiz hatirlatma: secilen gunun randevulari, her biri icin hazir mesajli WhatsApp dugmesi.
 * Mesajda musterinin onaylayip iptal edebilecegi baglanti var. Otomatik SMS acik olsa bile
 * burada WhatsApp'la hatirlatilan randevuya ayrica SMS gitmez.
 */
export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ gun?: string }> }) {
  const user = await requireUser();
  const tz = user.timezone;
  const today = todayIn(tz);
  const tomorrow = addDays(today, 1);
  const sp = await searchParams;
  const day = sp.gun && isValidDay(sp.gun) && sp.gun >= today ? sp.gun : tomorrow;
  const now = new Date();

  const rows = await withTenant(user.tenantId, (tx) =>
    tx
      .select({
        id: appointments.id, startsAt: appointments.startsAt, customerName: customers.name, customerPhone: customers.phone,
        serviceName: services.name, staffName: staff.name, confirmedAt: appointments.confirmedAt,
        smsStatus: appointments.smsStatus, waRemindedAt: appointments.waRemindedAt,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .where(and(
        eq(appointments.status, "booked"),
        gte(appointments.startsAt, zonedToUtc(day, 0, tz)),
        lt(appointments.startsAt, zonedToUtc(addDays(day, 1), 0, tz)),
      ))
      .orderBy(asc(appointments.startsAt)),
  );

  // Google yorum istegi: son 2 gunde tamamlanan randevular (hatirlatma istemeyen musteriler haric)
  const review = await withTenant(user.tenantId, async (tx) => {
    const [t] = await tx.select({ url: tenants.googleReviewUrl }).from(tenants).where(eq(tenants.id, user.tenantId));
    const done = t?.url
      ? await tx
          .select({
            id: appointments.id, startsAt: appointments.startsAt, customerName: customers.name, customerPhone: customers.phone,
            serviceName: services.name, requestedAt: appointments.reviewRequestedAt,
          })
          .from(appointments)
          .innerJoin(customers, eq(customers.id, appointments.customerId))
          .innerJoin(services, eq(services.id, appointments.serviceId))
          .where(and(
            eq(appointments.status, "completed"),
            eq(customers.reminderOptOut, false),
            gte(appointments.startsAt, zonedToUtc(addDays(today, -1), 0, tz)),
            lt(appointments.startsAt, zonedToUtc(addDays(today, 1), 0, tz)),
          ))
          .orderBy(desc(appointments.startsAt))
          .limit(40)
      : [];
    return { url: t?.url ?? null, rows: done };
  });

  const upcoming = rows.filter((r) => r.startsAt > now);
  const done = upcoming.filter((r) => r.waRemindedAt || r.smsStatus === "sent" || r.confirmedAt).length;
  const dayLong = formatDayLong(day, tz);
  const choices = [today, tomorrow, addDays(today, 2), addDays(today, 3)];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Hatırlatmalar"
        description="Müşterilerinize WhatsApp'tan tek dokunuşla hatırlatma gönderin. Mesajdaki bağlantıdan randevularını onaylayıp iptal edebilirler."
      />

      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {choices.map((d, i) => (
          <Link
            key={d}
            href={`/panel/hatirlatmalar?gun=${d}`}
            aria-current={d === day ? "date" : undefined}
            className={clsx(
              "chip h-9 shrink-0 border px-3.5 text-[13px]",
              d === day ? "border-ink bg-ink text-ink-fg" : "border-line bg-surface text-fg-2 hover:border-line-strong",
            )}
          >
            {i === 0 ? "Bugün" : i === 1 ? "Yarın" : formatDayLong(d, tz)}
          </Link>
        ))}
      </div>

      <section className="card overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-[15px] font-semibold capitalize">{dayLong}</h2>
          {upcoming.length > 0 && (
            <span className={clsx("tabular text-xs font-medium", done === upcoming.length ? "text-ok" : "text-fg-3")}>
              {done} / {upcoming.length} hatırlatıldı
            </span>
          )}
        </header>
        {upcoming.length === 0 ? (
          <EmptyState icon={CalendarX2} title="Hatırlatılacak randevu yok" description="Bu gün için bekleyen randevu bulunmuyor." />
        ) : (
          <ul className="divide-y divide-line">
            {upcoming.map((r) => {
              const text = reminderMessage({
                name: r.customerName, salon: user.tenantName, dayLong: day === tomorrow ? "yarın" : day === today ? "bugün" : dayLong,
                time: formatTime(r.startsAt, tz), service: r.serviceName, link: bookingLink(r.id),
              });
              return (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <p className="tabular w-12 shrink-0 text-[15px] font-semibold">{formatTime(r.startsAt, tz)}</p>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{r.customerName}</p>
                    <p className="truncate text-[13px] text-fg-3">{r.serviceName} · {r.staffName}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.confirmedAt && <Badge tone="ok" icon={CheckCheck}>Onayladı</Badge>}
                      {r.smsStatus === "sent" && <Badge tone="neutral" icon={MessageSquareText}>SMS gitti</Badge>}
                      {r.smsStatus === "failed" && <Badge tone="warn" icon={MessageSquareText}>SMS gitmedi</Badge>}
                      {r.waRemindedAt && <Badge tone="neutral" icon={MessageCircle}>WhatsApp gönderildi</Badge>}
                    </div>
                  </div>
                  <WaReminderButton id={r.id} href={waLink(r.customerPhone, text)} sent={!!r.waRemindedAt} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---- Google yorum istegi ---- */}
      <section className="card mt-5 overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-[15px] font-semibold">Google yorumu isteyin</h2>
            <p className="text-[13px] text-fg-3">Dün ve bugün tamamlanan randevular</p>
          </div>
          {review.rows.length > 0 && (
            <span className="tabular text-xs font-medium text-fg-3">{review.rows.filter((r) => r.requestedAt).length} / {review.rows.length} istendi</span>
          )}
        </header>
        {!review.url ? (
          <div className="flex items-start gap-3 px-4 py-4 text-sm text-fg-2 sm:px-5">
            <Star className="mt-0.5 size-4 shrink-0 text-fg-3" />
            <p>
              Google İşletme Profilinizin yorum bağlantısını{" "}
              {user.role === "owner" ? <Link href="/panel/yonetim#salon" className="font-medium text-brand hover:underline">Yönetim → Salon bilgileri</Link> : "salon sahibi Yönetim → Salon bilgileri"}{" "}
              bölümüne ekleyin; memnun müşterilerinizden tek dokunuşla yorum isteyebilirsiniz.
            </p>
          </div>
        ) : review.rows.length === 0 ? (
          <EmptyState icon={Star} title="Henüz tamamlanan randevu yok" description="Randevuyu takvimden &quot;Tamamlandı&quot; olarak işaretleyince burada görünür." />
        ) : (
          <ul className="divide-y divide-line">
            {review.rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <p className="tabular w-12 shrink-0 text-[15px] font-semibold">{formatTime(r.startsAt, tz)}</p>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.customerName}</p>
                  <p className="truncate text-[13px] text-fg-3">{r.serviceName}{r.startsAt < zonedToUtc(today, 0, tz) ? " · dün" : ""}</p>
                </div>
                <ReviewRequestButton
                  id={r.id}
                  href={waLink(r.customerPhone, reviewMessage({ name: r.customerName, salon: user.tenantName, link: review.url! }))}
                  sent={!!r.requestedAt}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-4 flex items-start gap-2 text-[13px] text-fg-3">
        <BellRing className="mt-0.5 size-4 shrink-0" />
        WhatsApp ücretsizdir; mesaj kendi telefonunuzdan gider. Otomatik SMS hatırlatmasını Yönetim → Hatırlatma bölümünden açabilirsiniz.
      </p>
    </div>
  );
}
