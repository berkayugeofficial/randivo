import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck2, CalendarX2, CircleCheck, Clock, MapPin, Navigation, Phone, Scissors, UserRound } from "lucide-react";
import { env } from "@/lib/env";
import { CANCEL_CUTOFF_MIN, findManagedBooking, rescheduleDays } from "@/lib/public-booking";
import { limit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { directionsUrl } from "@/lib/salon-info";
import { formatDayLong, formatTime, localDay, todayIn } from "@/lib/time";
import { RescheduleCard } from "./reschedule";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { Badge, tl, type Tone } from "@/components/ui";
import { LegalLinks } from "@/app/yasal/legal-page";
import { cancelBookingAction, confirmBookingAction } from "../../s/[slug]/actions";

// Baglanti gizli: arama motoruna girmesin, baska siteye Referer ile sizmasin
export const metadata: Metadata = { title: "Randevunuz", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, Tone]> = {
  booked: ["Aktif", "brand"],
  completed: ["Tamamlandı", "neutral"],
  cancelled: ["İptal edildi", "bad"],
  no_show: ["Gelinmedi", "warn"],
};

export default async function ManageBookingPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ yeni?: string; degisti?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const isNew = sp.yeni === "1";
  const changed = sp.degisti === "1";
  // Token tahmin denemelerine karsi (256 bit; yine de sinirla)
  if (!(await limit("publicManagePerIp", await clientIp()))) {
    return <Shell><p className="card p-5 text-sm text-fg-2">Çok fazla istek yapıldı. Lütfen daha sonra tekrar deneyin.</p></Shell>;
  }
  const b = await findManagedBooking(token);
  if (!b) notFound();
  const tz = b.timezone;
  const day = localDay(b.startsAt, tz);
  const link = `${env().APP_ORIGIN}/randevum/${token}`;
  const [label, tone]: [string, Tone] = b.status === "booked" && b.confirmed ? ["Geleceğim dediniz", "ok"] : (STATUS[b.status] ?? ["", "neutral"]);
  const directions = directionsUrl(b.address, b.mapsUrl);

  return (
    <Shell>
      {changed && b.status === "booked" && (
        <div className="mb-4 rounded-2xl border border-ok/30 bg-ok-soft p-4">
          <p className="flex items-center gap-2 font-semibold text-ok"><CalendarCheck2 className="size-5" />Randevunuzun saati değişti</p>
          <p className="mt-1.5 text-[13px] text-fg-2">Yeni saatiniz aşağıda. Salona bildirim gitti.</p>
        </div>
      )}
      {isNew && b.status === "booked" && (
        <div className="mb-4 rounded-2xl border border-ok/30 bg-ok-soft p-4">
          <p className="flex items-center gap-2 font-semibold text-ok"><CalendarCheck2 className="size-5" />Randevunuz alındı</p>
          <p className="mt-1.5 text-[13px] text-fg-2">
            Bu sayfanın bağlantısını saklayın: randevunuzu buradan görebilir ve gerekirse iptal edebilirsiniz.
          </p>
          <div className="mt-3"><CopyButton text={link} label="Bağlantıyı kopyala" className="btn-sm" /></div>
        </div>
      )}

      <section className="card overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-ink text-ink-fg"><Scissors className="size-4" /></span>
            <p className="truncate font-semibold">{b.salonName}</p>
          </div>
          <Badge tone={tone}>{label}</Badge>
        </header>
        <dl className="divide-y divide-line text-sm">
          <Row icon={<CalendarCheck2 className="size-4" />} label="Tarih"><span className="capitalize">{formatDayLong(day, tz)}</span></Row>
          <Row icon={<Clock className="size-4" />} label="Saat"><span className="tabular">{formatTime(b.startsAt, tz)} – {formatTime(b.endsAt, tz)}</span></Row>
          <Row icon={<Scissors className="size-4" />} label="Hizmet">{b.serviceName}{b.priceCents > 0 && <span className="tabular text-fg-3"> · {tl(b.priceCents)}</span>}</Row>
          <Row icon={<UserRound className="size-4" />} label="Berber">{b.staffName}</Row>
          {b.address && <Row icon={<MapPin className="size-4" />} label="Adres"><span className="font-normal text-fg-2">{b.address}</span></Row>}
        </dl>
      </section>

      <div className="mt-4 flex flex-wrap gap-2">
        {directions && b.status === "booked" && (
          <a href={directions} target="_blank" rel="noopener noreferrer" className="btn btn-secondary"><Navigation className="size-4" />Yol tarifi</a>
        )}
        {b.salonPhone && (
          <a href={`tel:${b.salonPhone}`} className="btn btn-secondary"><Phone className="size-4" />Salonu ara</a>
        )}
        {b.onlineBooking && <Link href={`/s/${b.salonSlug}`} className="btn btn-secondary">Yeni randevu al</Link>}
      </div>

      {b.status === "booked" && !isNew && (
        <div className="card mt-4 p-4 sm:p-5">
          {b.confirmed ? (
            <p className="flex items-center gap-2 text-sm font-medium text-ok"><CircleCheck className="size-4" />Geleceğinizi bildirdiniz. Sizi bekliyoruz!</p>
          ) : (
            <>
              <p className="text-sm font-medium">Randevunuza gelecek misiniz?</p>
              <p className="mt-0.5 mb-3 text-[13px] text-fg-3">Onaylarsanız salon sizi beklediğini bilir.</p>
              <ActionForm action={confirmBookingAction}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="btn btn-primary"><CircleCheck className="size-4" />Geleceğim</SubmitButton>
              </ActionForm>
            </>
          )}
        </div>
      )}

      {b.status === "booked" && b.canCancel && (
        <RescheduleCard token={token} days={rescheduleDays(b)} today={todayIn(tz)} initialDay={day} staffName={b.staffName} />
      )}

      {b.status === "booked" && (
        <div className="card mt-4 p-4 sm:p-5">
          {b.canCancel ? (
            <>
              <p className="text-sm font-medium">Gelemeyecek misiniz?</p>
              <p className="mt-0.5 mb-3 text-[13px] text-fg-3">İptal ederseniz saat başka bir müşteriye açılır ve salona bildirim gider.</p>
              <ActionForm action={cancelBookingAction} confirm="Randevunuz iptal edilsin mi?">
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="btn btn-danger"><CalendarX2 className="size-4" />Randevuyu iptal et</SubmitButton>
              </ActionForm>
            </>
          ) : (
            <p className="text-[13px] text-fg-3">
              Randevuya {CANCEL_CUTOFF_MIN} dakikadan az kaldığı için online iptal edilemiyor veya saati değiştirilemiyor. Değişiklik için lütfen salonu arayın.
            </p>
          )}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pt-6 pb-10 sm:pt-10">
      <h1 className="mb-5 text-[22px] font-semibold tracking-tight">Randevunuz</h1>
      {children}
      <LegalLinks className="mt-8" />
    </div>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <span className="text-fg-3">{icon}</span>
      <dt className="w-16 shrink-0 text-fg-3">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium">{children}</dd>
    </div>
  );
}
