import Image from "next/image";
import { Check, Scissors } from "lucide-react";
import salon from "@/assets/salon.jpg";
import { AppPreview } from "./app-preview";
import { LegalLinks } from "@/app/yasal/legal-page";

const features = [
  "Online randevu sayfası",
  "SMS ve WhatsApp hatırlatma",
  "Telefonu yapay zeka açar",
  "Aynı saate iki randevu verilemez",
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5 lg:gap-3">
      <span className="flex size-9 items-center justify-center rounded-[11px] bg-white text-[#0e0f12] lg:size-10 lg:rounded-xl">
        <Scissors className="size-[18px] lg:size-5" />
      </span>
      <span className="text-base font-semibold lg:text-lg">Berber Randevu</span>
    </div>
  );
}

/**
 * Giris, kayit, sifre ve e-posta dogrulama sayfalarinin ortak kabugu.
 * Masaustu: solda salon fotografi + uygulama goruntusu, sagda form.
 * Telefon: ustte fotograf seridi, altinda fotografin uzerine binen form karti.
 * Tek fotograf ogesi kullanilir; ekran boyuna gore yerlesimi degisir (iki kez indirilmez).
 */
export function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[1.15fr_1fr]">
      {/* ---------- Fotograf paneli ---------- */}
      <aside className="relative h-[240px] shrink-0 overflow-hidden bg-[#2b2622] text-white lg:h-auto lg:min-h-dvh">
        <Image
          src={salon}
          alt=""
          fill
          preload
          placeholder="blur"
          sizes="(min-width: 1024px) 55vw, 100vw"
          className="object-cover object-center lg:object-[35%_center]"
        />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,12,0.2)_0%,rgba(10,10,12,0.85)_100%)] lg:hidden" />
        <div aria-hidden className="absolute inset-0 hidden bg-[linear-gradient(90deg,rgba(10,10,12,0.9)_0%,rgba(10,10,12,0.55)_55%,rgba(10,10,12,0.35)_100%)] lg:block" />

        <div className="relative flex h-full flex-col px-[22px] pt-6 pb-12 lg:min-h-dvh lg:gap-8 lg:p-12">
          <Logo />

          {/* Telefon: kisa baslik */}
          <p className="mt-auto text-[26px] leading-[1.15] font-bold tracking-tight lg:hidden">
            Koltuklarınız dolu,<br />telefonunuz sessiz.
          </p>

          {/* Masaustu: baslik, ozellikler, uygulama goruntusu */}
          <div className="hidden flex-1 items-end justify-between gap-10 lg:flex">
            <div className="max-w-[400px] min-w-0">
              <h2 className="text-[38px] leading-[1.12] font-bold tracking-tight">Müşteri randevusunu alsın, siz işinize bakın.</h2>
              <ul className="mt-7 space-y-3">
                {features.map((f) => (
                  <li key={f} className="flex items-center gap-2.5 text-[15px] text-white/90">
                    <Check className="size-4 shrink-0 text-[#8bb8f0]" strokeWidth={2.4} />{f}
                  </li>
                ))}
              </ul>
              <p className="mt-10 text-xs text-white/55">© {new Date().getFullYear()} Berber Randevu</p>
            </div>
            <AppPreview className="mb-6 hidden xl:block" />
          </div>
        </div>
      </aside>

      {/* ---------- Form ---------- */}
      <main className="relative -mt-7 flex flex-1 flex-col rounded-t-[26px] bg-bg px-[22px] pt-7 pb-10 sm:px-10 lg:mt-0 lg:justify-center lg:rounded-none lg:py-14">
        <div className="mx-auto w-full max-w-[400px]">
          <h1 className="text-[23px] font-semibold tracking-tight lg:text-[26px]">{title}</h1>
          <p className="mt-1 mb-6 text-[15px] text-fg-3 lg:mt-1.5 lg:mb-8">{subtitle}</p>
          {children}
          <p className="mt-8 text-center text-sm text-fg-3">{footer}</p>
          <LegalLinks className="mt-6" />
        </div>
      </main>
    </div>
  );
}
