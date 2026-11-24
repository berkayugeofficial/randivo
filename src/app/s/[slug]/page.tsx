import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Clock, MapPin, Navigation, Phone, Scissors } from "lucide-react";
import { findPublicTenant, publicCatalog } from "@/lib/public-booking";
import { directionsUrl } from "@/lib/salon-info";
import { salonImages } from "@/lib/salon-images";
import { env } from "@/lib/env";
import { addDays, todayIn } from "@/lib/time";
import { EmptyState } from "@/components/ui";
import { LegalLinks } from "@/app/yasal/legal-page";
import { BotCheck } from "@/components/bot-check";
import { PublicBookingForm } from "./booking-form";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await findPublicTenant((await params).slug);
  if (!t) return { title: "Salon bulunamadı" };
  const img = await salonImages((await params).slug);
  const og = img.cover ?? img.logo;
  return {
    // WhatsApp/Instagram'da paylasilinca onizlemede salonun fotografi gorunsun
    openGraph: og ? { images: [{ url: `${env().APP_ORIGIN}${og.url}`, width: og.width, height: og.height }] } : undefined,
    title: { absolute: `${t.name} · Online randevu` },
    description: `${t.name} için boş saatleri görün ve online randevu alın.`,
    // Salonun kendi randevu sayfasi arama motorlarinda bulunabilsin
    robots: { index: true, follow: false },
  };
}

const fmtPhone = (e164: string) =>
  e164.startsWith("+90") && e164.length === 13
    ? `0${e164.slice(3, 6)} ${e164.slice(6, 9)} ${e164.slice(9, 11)} ${e164.slice(11)}`
    : e164;

export default async function PublicBookingPage({ params }: Props) {
  const { slug } = await params;
  const t = await findPublicTenant(slug);
  if (!t) notFound();
  const [{ services, staff, hours }, img] = await Promise.all([publicCatalog(t.id), salonImages(slug)]);
  const today = todayIn(t.timezone);
  const days = Array.from({ length: t.maxDays }, (_, i) => addDays(today, i));

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pt-6 pb-10 sm:pt-10">
      {img.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img.cover.url} alt={`${t.name} salonu`} width={img.cover.width} height={img.cover.height} fetchPriority="high"
          className="-mx-4 -mt-6 mb-5 aspect-[16/8] w-[calc(100%+2rem)] max-w-none object-cover sm:mx-0 sm:mt-0 sm:w-full sm:rounded-3xl sm:aspect-[16/7]" />
      )}
      <header className="mb-6 flex items-center gap-3">
        {img.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img.logo.url} alt={`${t.name} logosu`} width={44} height={44}
            className="size-11 shrink-0 rounded-2xl border border-line bg-white object-contain p-1" />
        ) : (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-ink-fg">
            <Scissors className="size-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] leading-tight font-semibold tracking-tight">{t.name}</h1>
          <p className="text-sm text-fg-3">Online randevu</p>
        </div>
        {t.phoneNumber && (
          <a href={`tel:${t.phoneNumber}`} className="btn btn-secondary btn-sm shrink-0">
            <Phone className="size-3.5" />
            <span className="tabular hidden sm:inline">{fmtPhone(t.phoneNumber)}</span>
            <span className="sm:hidden">Ara</span>
          </a>
        )}
      </header>

      <SalonInfo address={t.address} mapsUrl={t.mapsUrl} hours={hours} />

      {services.length === 0 || staff.length === 0 ? (
        <div className="card">
          <EmptyState icon={Scissors} title="Şu an online randevu verilemiyor" description="Randevu için lütfen salonu arayın." />
        </div>
      ) : (
        <PublicBookingForm slug={slug} services={services} staff={staff} days={days} today={today} botCheck={<BotCheck />} />
      )}

      <p className="mt-8 text-center text-xs text-fg-3">Randivo ile çalışır</p>
      <LegalLinks className="mt-2" />
    </div>
  );
}

/** Adres + yol tarifi + calisma saatleri */
function SalonInfo({ address, mapsUrl, hours }: { address: string | null; mapsUrl: string | null; hours: { days: string; hours: string | null }[] }) {
  const directions = directionsUrl(address, mapsUrl);
  const open = hours.filter((h) => h.hours);
  if (!address && !directions && open.length === 0) return null;
  return (
    <section className="card mb-4 divide-y divide-line text-sm">
      {(address || directions) && (
        <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
          <MapPin className="size-4 shrink-0 text-fg-3" />
          <p className="min-w-0 flex-1 text-fg-2">{address ?? "Konum"}</p>
          {directions && (
            <a href={directions} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm shrink-0">
              <Navigation className="size-3.5" />Yol tarifi
            </a>
          )}
        </div>
      )}
      {open.length > 0 && (
        <div className="flex gap-3 px-4 py-3 sm:px-5">
          <Clock className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {hours.map((h) => (
              <div key={h.days} className="contents">
                <dt className="text-fg-3">{h.days}</dt>
                <dd className={h.hours ? "tabular text-fg-2" : "text-fg-3"}>{h.hours ?? "Kapalı"}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
