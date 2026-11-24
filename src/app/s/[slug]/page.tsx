import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Phone, Scissors } from "lucide-react";
import { findPublicTenant, publicCatalog } from "@/lib/public-booking";
import { addDays, todayIn } from "@/lib/time";
import { EmptyState } from "@/components/ui";
import { PublicBookingForm } from "./booking-form";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await findPublicTenant((await params).slug);
  if (!t) return { title: "Salon bulunamadı" };
  return {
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
  const { services, staff } = await publicCatalog(t.id);
  const today = todayIn(t.timezone);
  const days = Array.from({ length: t.maxDays }, (_, i) => addDays(today, i));

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pt-6 pb-10 sm:pt-10">
      <header className="mb-6 flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-ink-fg">
          <Scissors className="size-5" />
        </span>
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

      {services.length === 0 || staff.length === 0 ? (
        <div className="card">
          <EmptyState icon={Scissors} title="Şu an online randevu verilemiyor" description="Randevu için lütfen salonu arayın." />
        </div>
      ) : (
        <PublicBookingForm slug={slug} services={services} staff={staff} days={days} today={today} />
      )}

      <p className="mt-8 text-center text-xs text-fg-3">Berber Randevu ile çalışır</p>
    </div>
  );
}
