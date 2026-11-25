import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { Archivo } from "next/font/google";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { INVITE_EXTERNAL, INVITE_HREF } from "@/lib/site";
import { CloseOnClick } from "./close-on-click";

import stripChairs from "@/assets/landing/strip-chairs.jpg";
import stripCounter from "@/assets/landing/strip-counter.jpg";
import stripFrames from "@/assets/landing/strip-frames.jpg";
import stripMirrors from "@/assets/landing/strip-mirrors.jpg";
import stripChairs2 from "@/assets/landing/strip-chairs2.jpg";
import stripShelves from "@/assets/landing/strip-shelves.jpg";
import stripTools from "@/assets/landing/strip-tools.jpg";
import stripWindow from "@/assets/landing/strip-window.jpg";
import salonWideBw from "@/assets/landing/salon-wide-bw.jpg";
import salonPhoto from "@/assets/salon.jpg";
import shotBooking from "@/assets/landing/shot-booking.webp";
import shotTimes from "@/assets/landing/shot-booking-times.webp";
import shotPanel from "@/assets/landing/shot-panel.webp";
import shotKazanc from "@/assets/landing/shot-kazanc.webp";
import shotHatirlat from "@/assets/landing/shot-hatirlat.webp";
import shotMusteriler from "@/assets/landing/shot-musteriler.webp";
import shotDesktop from "@/assets/landing/shot-panel-desktop.webp";

/*
 * Randivo tanitim sayfasi (giris yapmamis ziyaretci). Bilerek sade: siyah / kirik beyaz zemin,
 * tek vurgu rengi, gercek salon fotograflari ve uygulamanin gercek ekran goruntuleri.
 * Uydurma rakam, musteri yorumu ya da fiyat yoktur.
 */

const display = Archivo({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-display", display: "swap" });

const INK = "#0a0a0a";
const PAPER = "#f1efe9";
const LIME = "#dcf25a";

const STRIP = [stripChairs, stripTools, stripFrames, stripCounter, stripChairs2, stripMirrors, stripShelves, stripWindow];
const MARQUEE = ["Online randevu", "SMS hatırlatma", "WhatsApp", "Telefon asistanı", "Kazanç raporu", "Engelli numaralar", "Müşteri rehberi", "Telefonda uygulama"];

/* ---------------------------------------------------------------- */

function Display({ as: Tag = "h2", className = "", children }: { as?: "h1" | "h2" | "h3"; className?: string; children: React.ReactNode }) {
  return (
    <Tag className={`font-[family-name:var(--font-display)] font-[900] uppercase leading-[0.92] tracking-[-0.02em] [word-spacing:0.12em] [font-stretch:112%] ${className}`}>
      {children}
    </Tag>
  );
}

function Label({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`mb-5 text-[12px] font-medium uppercase tracking-[0.18em] ${dark ? "text-white/55" : "text-black/50"}`}>
      [ {children} ]
    </p>
  );
}

function InviteButton({ className = "", children = "Davet iste" }: { className?: string; children?: React.ReactNode }) {
  const cls = `inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold text-black transition hover:brightness-95 active:scale-[0.98] ${className}`;
  return INVITE_EXTERNAL ? (
    <a href={INVITE_HREF} target="_blank" rel="noopener" className={cls} style={{ background: LIME }}>
      {children} <ArrowUpRight className="size-4" />
    </a>
  ) : (
    <Link href={INVITE_HREF} className={cls} style={{ background: LIME }}>
      {children} <ArrowRight className="size-4" />
    </Link>
  );
}

/** Telefon cercevesi icinde gercek ekran goruntusu */
function Phone({ src, alt, className = "", priority = false }: { src: StaticImageData; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={`relative rounded-[2.6rem] bg-[#111] p-[9px] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.55),inset_0_0_0_1px_rgba(255,255,255,0.12)] ${className}`}>
      <div className="relative overflow-hidden rounded-[2.05rem] bg-[#f5f5f3]">
        {/* Durum cubugu: ekran goruntusunun ustunu centik kapatmasin */}
        <div aria-hidden className="relative flex h-[30px] items-center justify-between px-6 text-[11px] font-semibold text-black">
          <span>09:41</span>
          <span className="absolute left-1/2 top-[7px] h-[18px] w-[72px] -translate-x-1/2 rounded-full bg-[#111]" />
          <span className="flex items-center gap-1">
            <svg viewBox="0 0 18 12" className="h-[9px] w-auto" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="7" rx="1" /><rect x="10" y="2" width="3" height="10" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
            <svg viewBox="0 0 26 12" className="h-[10px] w-auto"><rect x="0.5" y="0.5" width="22" height="11" rx="3" fill="none" stroke="currentColor" strokeOpacity="0.4" /><rect x="2" y="2" width="16" height="8" rx="1.8" fill="currentColor" /><rect x="23.5" y="4" width="2" height="4" rx="1" fill="currentColor" fillOpacity="0.4" /></svg>
          </span>
        </div>
        <Image src={src} alt={alt} sizes="(min-width: 1024px) 300px, 70vw" priority={priority} placeholder="blur" className="h-auto w-full" />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/85 text-white backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Randivo ana sayfa">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" width={32} height={32} className="size-8 rounded-[9px] ring-1 ring-white/25" />
          <span className="text-[17px] font-semibold tracking-tight">Randivo</span>
        </Link>
        <nav className="ml-6 hidden items-center gap-7 text-[14px] text-white/70 md:flex" aria-label="Sayfa bölümleri">
          <a href="#ozellikler" className="transition hover:text-white">Özellikler</a>
          <a href="#nasil" className="transition hover:text-white">Nasıl çalışır</a>
          <a href="#sorular" className="transition hover:text-white">Sorular</a>
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <Link href="/giris" className="rounded-full px-3 py-2 text-[14px] font-medium text-white/85 transition hover:text-white">Giriş yap</Link>
          <InviteButton className="!hidden !h-10 !px-4 !text-[14px] sm:!inline-flex" />
          {/* Telefonda bolum menusu (JS'siz) */}
          <details className="group relative md:hidden">
            <summary aria-label="Menü" className="flex size-10 cursor-pointer list-none items-center justify-center rounded-full border border-white/20 [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="flex w-4 flex-col gap-[5px]">
                <span className="h-[1.5px] bg-white transition group-open:translate-y-[3.25px] group-open:rotate-45" />
                <span className="h-[1.5px] bg-white transition group-open:-translate-y-[3.25px] group-open:-rotate-45" />
              </span>
            </summary>
            <CloseOnClick className="absolute right-0 top-12 w-56 overflow-hidden rounded-2xl border border-white/10 bg-[#141414] p-2 text-[15px] shadow-2xl">
              <a href="#ozellikler" className="block rounded-xl px-4 py-3 hover:bg-white/5">Özellikler</a>
              <a href="#nasil" className="block rounded-xl px-4 py-3 hover:bg-white/5">Nasıl çalışır</a>
              <a href="#sorular" className="block rounded-xl px-4 py-3 hover:bg-white/5">Sorular</a>
              <Link href={INVITE_HREF} className="mt-1 block rounded-xl px-4 py-3 font-semibold text-black" style={{ background: LIME }}>Davet iste</Link>
            </CloseOnClick>
          </details>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden text-white" style={{ background: INK }}>
      <div className="mx-auto max-w-[1200px] px-5 pt-14 sm:px-8 lg:pt-20">
        <Label dark>Berber salonları için randevu sistemi</Label>
        <Display as="h1" className="text-[clamp(2.1rem,9.8vw,8.4rem)]">
          Koltuğunuz
          <br />
          boş kalmasın.
        </Display>

        <div className="grid gap-12 pb-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-10">
          <div className="pt-8 lg:pt-10">
            <p className="max-w-[34rem] text-[17px] leading-relaxed text-white/70 sm:text-[19px]">
              Müşterileriniz gece gündüz online randevu alır, hatırlatma mesajı kendiliğinden gider, randevular telefonunuza
              anında düşer. Siz sadece işinize bakarsınız.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <InviteButton />
              <a href="#nasil" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 px-6 text-[15px] font-medium text-white transition hover:border-white/45">
                Nasıl çalışır
              </a>
            </div>
            <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-white/55">
              <li>Müşteriye uygulama indirtmez</li>
              <li>Türkçe, telefona göre tasarlandı</li>
              <li>Veriler Türkiye'de</li>
            </ul>
          </div>

          {/* Iki telefon: musteri ve berber. Alttaki fotograf seridinin ustune tasar. */}
          <div className="relative z-10 mx-auto -mb-44 h-[520px] w-full max-w-[460px] sm:-mb-56 sm:h-[600px]">
            <div className="absolute left-0 top-12 w-[56%] -rotate-[5deg]">
              <Phone src={shotTimes} alt="Müşterinin gördüğü online randevu sayfası: saat seçimi" priority />
            </div>
            <div className="absolute right-0 top-0 w-[56%] rotate-[4deg]">
              <Phone src={shotPanel} alt="Berberin gördüğü günlük takvim" priority />
            </div>
          </div>
        </div>
      </div>

      {/* Kemerli fotograf seridi */}
      <div className="relative mt-8">
        <div className="landing-marquee flex w-max gap-2 pb-0 sm:gap-3" aria-hidden>
          {[...STRIP, ...STRIP].map((img, i) => (
            <div key={i} className="relative h-[220px] w-[176px] shrink-0 overflow-hidden rounded-t-full sm:h-[300px] sm:w-[240px]">
              <Image src={img} alt="" fill sizes="240px" className="object-cover" placeholder="blur" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Marquee() {
  const items = [...MARQUEE, ...MARQUEE];
  return (
    <div className="overflow-hidden border-y border-black py-5" style={{ background: LIME }}>
      <div className="landing-marquee landing-marquee-fast flex w-max items-center gap-10 pr-10">
        {items.map((t, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap">
            <span className="font-[family-name:var(--font-display)] text-[clamp(1.4rem,3vw,2.2rem)] font-[900] uppercase tracking-[-0.01em] text-black [font-stretch:112%]">{t}</span>
            <Plus aria-hidden className="size-5 text-black" strokeWidth={3} />
          </span>
        ))}
      </div>
    </div>
  );
}

function Problem() {
  const rows = [
    ["01", "Makas elinizdeyken telefon çalıyor.", "Randivo'da müşteri boş saatleri kendisi görür, randevusunu kendisi alır. Telefonu açan sesli asistan da var."],
    ["02", "Defterdeki randevular karışıyor.", "Her berberin günü tek ekranda. Yeni randevu, iptal ve saat değişikliği anında telefonunuza bildirim olarak gelir."],
    ["03", "Gelmeyen müşteri koltuğu boş bırakıyor.", "Randevudan önce SMS ya da WhatsApp hatırlatması gider; müşteri bir dokunuşla onaylar ya da iptal eder."],
  ];
  return (
    <section style={{ background: PAPER }} className="text-black">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-32">
        <div>
          <Label>Tanıdık geldi mi?</Label>
          <Display className="text-[clamp(2.4rem,5.2vw,4.2rem)]">
            Berberin derdi
            <br />
            makas değil,
            <br />
            telefon.
          </Display>
          <div className="relative mt-10 aspect-[4/3] overflow-hidden rounded-[28px]">
            <Image src={salonWideBw} alt="Siyah beyaz berber salonu içi" fill sizes="(min-width: 1024px) 480px, 90vw" className="object-cover" placeholder="blur" />
          </div>
        </div>
        <ol className="divide-y divide-black/15 self-end border-y border-black/15">
          {rows.map(([n, t, d]) => (
            <li key={n} className="grid grid-cols-[3.5rem_1fr] gap-4 py-8 sm:grid-cols-[5rem_1fr]">
              <span className="font-[family-name:var(--font-display)] text-[28px] font-[900] text-black/30 [font-stretch:112%]">{n}</span>
              <div>
                <h3 className="text-[22px] font-semibold leading-snug tracking-tight sm:text-[26px]">{t}</h3>
                <p className="mt-3 max-w-[32rem] text-[16px] leading-relaxed text-black/65">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const FEATURES: { tag: string; title: string; text: string; points: string[]; shot: StaticImageData; alt: string; photo: StaticImageData }[] = [
  {
    tag: "Müşteri için · 7/24",
    title: "Salonunuza özel online randevu sayfası",
    text: "Instagram biyografinize, Google işletme profilinize ya da WhatsApp'a koyacağınız tek bir link. Müşteri hizmeti, berberi ve boş saati seçer; uygulama indirmez, üye olmaz.",
    points: ["Salonunuzun fotoğrafı, logosu, adresi ve yol tarifi", "Sadece gerçekten boş saatler görünür", "Randevusunu linkten kendisi değiştirir ya da iptal eder"],
    shot: shotTimes,
    alt: "Online randevu sayfasında saat seçimi",
    photo: stripChairs2,
  },
  {
    tag: "Gelmeyen müşteriye karşı",
    title: "SMS ve WhatsApp hatırlatma",
    text: "Randevudan önce müşterinize hatırlatma gider, mesajdaki linkten onaylar ya da iptal eder. Boşalan saat yeniden randevuya açılır.",
    points: ["Otomatik SMS ya da tek dokunuşla WhatsApp", "Kimin hatırlatıldığı listede görünür", "Hatırlatma saatini siz seçersiniz"],
    shot: shotHatirlat,
    alt: "Hatırlatmalar ekranı",
    photo: stripTools,
  },
  {
    tag: "Berber için",
    title: "Bütün gün tek ekranda",
    text: "Her berberin randevuları ayrı sütunda. Yeni randevu düştüğünde telefonunuza bildirim gelir; telefonla gelen müşteriyi saniyeler içinde kendiniz eklersiniz.",
    points: ["Berber başına çalışma saatleri ve izinler", "Tamamlandı, gelmedi, iptal işaretleri", "Telefona uygulama gibi kurulur, bildirim gönderir"],
    shot: shotPanel,
    alt: "Günlük randevu takvimi",
    photo: stripMirrors,
  },
  {
    tag: "Salon sahibi için",
    title: "Ne kazandığınızı her gün görün",
    text: "Günlük kazanç, geçen haftayla karşılaştırma, ay toplamı, ortalama fiş ve gelmeyen müşteri sayısı. Hepsi tamamlanan randevulardan kendiliğinden hesaplanır.",
    points: ["Gün sonu tahmini ve bekleyen tutar", "Online ve telefon asistanından gelen randevular ayrı", "Tüm veriler Excel olarak indirilebilir"],
    shot: shotKazanc,
    alt: "Kazanç raporu ekranı",
    photo: stripCounter,
  },
];

const MORE = [
  ["Telefon asistanı", "Sanal numaranızı arayan müşteriyle sesli asistan konuşur, boş saate randevu verir. İsteğe bağlıdır."],
  ["Engelli numaralar", "Sürekli gelmeyen numaraları engelleyin; online ve telefondan randevu alamazlar."],
  ["Rehberden aktarma", "Müşteri listenizi telefon rehberinden, Excel'den ya da yapıştırarak bir dakikada yükleyin."],
  ["Birden fazla berber", "Her çalışanın kendi hesabı ve takvimi; kazanç ve yönetim sadece salon sahibinde."],
  ["Kapalı günler ve izinler", "Bayram, tatil ya da bir berberin izni; o günlere randevu verilmez."],
  ["Verileriniz sizin", "Müşteri ve randevu kayıtlarının tamamını istediğiniz an Excel olarak indirin."],
];

function Features() {
  return (
    <section id="ozellikler" style={{ background: PAPER }} className="scroll-mt-16 text-black">
      <div className="mx-auto max-w-[1200px] px-5 pb-24 sm:px-8 lg:pb-32">
        <div className="border-t border-black/15 pt-20 lg:pt-28">
          <Label>Özellikler</Label>
          <Display className="max-w-[14ch] text-[clamp(2.4rem,5.6vw,4.6rem)]">Salonunuz için gereken her şey</Display>
        </div>

        <div className="mt-16 space-y-20 lg:mt-24 lg:space-y-28">
          {FEATURES.map((f, i) => (
            <article key={f.title} className={`grid items-center gap-10 lg:grid-cols-2 lg:gap-16 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              <div className="relative h-[460px] overflow-hidden rounded-[28px] bg-black sm:h-[560px]">
                <Image src={f.photo} alt="" fill sizes="(min-width: 1024px) 560px, 92vw" className="object-cover opacity-55" placeholder="blur" />
                <div className="absolute inset-x-0 top-10 flex justify-center px-6 sm:top-14">
                  <Phone src={f.shot} alt={f.alt} className="w-[66%] max-w-[300px]" />
                </div>
              </div>
              <div>
                <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-black/50">{f.tag}</p>
                <h3 className="mt-3 text-[clamp(1.8rem,3.2vw,2.6rem)] font-semibold leading-[1.1] tracking-[-0.02em]">{f.title}</h3>
                <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-black/65">{f.text}</p>
                <ul className="mt-7 space-y-3 border-t border-black/15 pt-6">
                  {f.points.map((p) => (
                    <li key={p} className="flex gap-3 text-[15px] text-black/80">
                      <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-black" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-24 grid gap-px overflow-hidden rounded-[28px] border border-black/15 bg-black/15 sm:grid-cols-2 lg:mt-32 lg:grid-cols-3">
          {MORE.map(([t, d]) => (
            <div key={t} className="bg-[#f1efe9] p-7 sm:p-8">
              <h3 className="text-[19px] font-semibold tracking-tight">{t}</h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-black/60">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function CustomerView() {
  const steps: [string, string, string, StaticImageData][] = [
    ["01", "Hizmeti seçer", "Fiyatları ve süreleri görür, salonunuzun fotoğrafı ve adresi de orada.", shotBooking],
    ["02", "Boş saati seçer", "Sadece gerçekten boş olan saatler görünür; çakışma olmaz.", shotTimes],
    ["03", "Kayıtlı müşteri olur", "Adı ve numarası rehberinize eklenir; bir sonraki randevuda tanınır.", shotMusteriler],
  ];
  return (
    <section id="nasil" className="scroll-mt-16 text-white" style={{ background: INK }}>
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-end">
          <div>
            <Label dark>Müşteriniz ne görüyor</Label>
            <Display className="text-[clamp(2.4rem,5.6vw,4.6rem)]">
              Uygulama yok.
              <br />
              Üyelik yok.
            </Display>
          </div>
          <p className="max-w-[30rem] text-[17px] leading-relaxed text-white/65 lg:justify-self-end">
            Müşteriniz linke dokunur, birkaç adımda randevusunu alır. Randevudan önce gelen mesajdaki linkten onaylar,
            saatini değiştirir ya da iptal eder.
          </p>
        </div>

        <ol className="mt-16 grid gap-12 sm:grid-cols-3 sm:gap-6 lg:mt-20 lg:gap-10">
          {steps.map(([n, t, d, img]) => (
            <li key={n}>
              <Phone src={img} alt={t} className="mx-auto w-[78%] max-w-[300px] sm:w-full" />
              <div className="mt-8 flex gap-4">
                <span className="font-[family-name:var(--font-display)] text-[22px] font-[900] [font-stretch:112%]" style={{ color: LIME }}>{n}</span>
                <div>
                  <h3 className="text-[20px] font-semibold tracking-tight">{t}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-white/60">{d}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>

        {/* Hatirlatma mesaji: uygulamanin gonderdigi metin bicimiyle */}
        <div className="mt-20 grid gap-8 rounded-[28px] border border-white/12 p-6 sm:p-10 lg:mt-24 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-white/50">Randevudan önce giden mesaj</p>
            <p className="mt-3 max-w-[30rem] text-[22px] font-semibold leading-snug tracking-tight">Tek SMS'e sığar, linkten onay ya da iptal tek dokunuş.</p>
          </div>
          <div className="w-full max-w-[380px] rounded-[22px] bg-[#1c1c1e] p-5 text-[15px] leading-relaxed text-white/90 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
            <p className="mb-2 text-[12px] font-medium text-white/45">SMS · şimdi</p>
            Mehmet, yarın 10:30 Özar Kuaför randevunuz var. Onay/iptal: <span className="underline decoration-white/40 underline-offset-2">randivo.tr/r/…</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function BarberView() {
  return (
    <section style={{ background: PAPER }} className="overflow-hidden text-black">
      <div className="mx-auto max-w-[1200px] px-5 pt-24 sm:px-8 lg:pt-32">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-end">
          <div>
            <Label>Siz ne görüyorsunuz</Label>
            <Display className="text-[clamp(2.4rem,5.6vw,4.6rem)]">Bütün salon, tek bakışta.</Display>
          </div>
          <p className="max-w-[30rem] text-[17px] leading-relaxed text-black/65 lg:justify-self-end">
            Bilgisayarda geniş takvim, telefonda cebinizde. Aynı hesap, aynı anda; bir randevu düştüğünde her ekran kendiliğinden yenilenir.
          </p>
        </div>
        <div className="relative mt-14 lg:mt-20">
          <div className="overflow-hidden rounded-t-[22px] border border-b-0 border-black/15 bg-white shadow-[0_40px_90px_-40px_rgba(0,0,0,0.35)]">
            <div className="flex h-10 items-center gap-2 border-b border-black/10 bg-[#fafaf8] px-4" aria-hidden>
              <span className="size-3 rounded-full bg-black/15" />
              <span className="size-3 rounded-full bg-black/15" />
              <span className="size-3 rounded-full bg-black/15" />
              <span className="ml-4 rounded-md bg-black/5 px-3 py-1 text-[12px] text-black/45">randivo.tr/panel</span>
            </div>
            <Image src={shotDesktop} alt="Randivo panelinde iki berberin günlük takvimi" sizes="(min-width: 1200px) 1136px, 96vw" placeholder="blur" className="h-auto w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Start() {
  const steps = [
    ["01", "Davetinizi alın", "Salon hesapları davetle açılır. Davet linkiniz gelince salonunuzun adını ve şifrenizi belirlersiniz."],
    ["02", "Salonunuzu kurun", "Hizmetler ve fiyatlar, berberler, çalışma saatleri, fotoğraf ve logo. Ortalama beş dakika."],
    ["03", "Linkinizi paylaşın", "Instagram biyografisine, Google işletme profiline ve WhatsApp durumuna koyun. Randevular gelmeye başlar."],
  ];
  return (
    <section style={{ background: PAPER }} className="text-black">
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8 lg:py-32">
        <Label>Nasıl başlarsınız</Label>
        <Display className="text-[clamp(2.4rem,5.6vw,4.6rem)]">Üç adım, bir kahve süresi.</Display>
        <ol className="mt-14 grid border-t border-black/15 lg:mt-20 lg:grid-cols-3">
          {steps.map(([n, t, d], i) => (
            <li key={n} className={`py-10 lg:px-10 lg:py-12 ${i ? "border-t border-black/15 lg:border-l lg:border-t-0" : "lg:pl-0"}`}>
              <span className="font-[family-name:var(--font-display)] text-[64px] font-[900] leading-none text-black/12 [font-stretch:112%]">{n}</span>
              <h3 className="mt-6 text-[24px] font-semibold tracking-tight">{t}</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-black/60">{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Trust() {
  const items = [
    ["Veriler Türkiye'de", "Müşteri adları ve telefon numaraları Türkiye'deki sunucuda saklanır."],
    ["Her salon ayrı", "Bir salonun verisini başka bir salon göremez; bu kural veritabanı seviyesinde uygulanır."],
    ["Her gece şifreli yedek", "Veritabanı her gece yedeklenir, şifreli bir kopyası ayrı bir yerde tutulur."],
    ["KVKK'ya göre", "Online randevu formunda aydınlatma metni ve açık onay vardır; telefon numaraları kayıtlarda maskelenir."],
  ];
  return (
    <section className="relative overflow-hidden text-white" style={{ background: INK }}>
      <Image src={salonPhoto} alt="" fill sizes="100vw" className="object-cover opacity-[0.18] grayscale" placeholder="blur" />
      <div className="relative mx-auto max-w-[1200px] px-5 py-24 sm:px-8 lg:py-32">
        <Label dark>Güven</Label>
        <Display className="max-w-[16ch] text-[clamp(1.75rem,7.4vw,4.6rem)]">Müşterileriniz size emanet. Bize de.</Display>
        <div className="mt-14 grid gap-px overflow-hidden rounded-[28px] bg-white/12 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
          {items.map(([t, d]) => (
            <div key={t} className="bg-[#0a0a0a]/80 p-7 backdrop-blur-sm sm:p-8">
              <h3 className="text-[19px] font-semibold tracking-tight">{t}</h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-white/60">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["Müşterilerimin uygulama indirmesi gerekiyor mu?", "Hayır. Müşteriniz salonunuzun linkine dokunur ve randevusunu tarayıcıdan alır. Üye olması da gerekmez."],
  ["Hatırlatma mesajları ücretli mi?", "WhatsApp hatırlatmaları ücretsizdir; mesaj tek dokunuşla kendi telefonunuzdan gider. Otomatik SMS için bir SMS paketi gerekir, SMS ücreti paketin fiyatına göredir."],
  ["Birden fazla berber çalışıyor, olur mu?", "Olur. Her berberin kendi çalışma saatleri, izinleri ve takvimi vardır. Müşteri berber seçebilir ya da \"fark etmez\" diyebilir."],
  ["Mevcut müşteri listemi aktarabilir miyim?", "Evet. Telefon rehberinden, Excel ya da CSV dosyasından veya listeyi yapıştırarak yükleyebilirsiniz. Aynı numara iki kez eklenmez."],
  ["Telefon asistanı nasıl çalışıyor?", "Salonunuzun sanal numarasını arayan müşteriyle sesli asistan konuşur, boş saatleri söyler ve randevuyu takvime yazar. İsteğe bağlı bir özelliktir."],
  ["Verilerimi dışarı alabilir miyim?", "Evet. Müşteri ve randevu kayıtlarının tamamını istediğiniz an Excel dosyası olarak indirebilirsiniz."],
  ["Nasıl kayıt olurum?", "Salon hesapları davetle açılır. \"Davet iste\" ile bize ulaşın; davet linkinizi gönderelim."],
];

function Faq() {
  return (
    <section id="sorular" style={{ background: PAPER }} className="scroll-mt-16 text-black">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:py-32">
        <div>
          <Label>Sorular</Label>
          <Display className="text-[clamp(2.4rem,5vw,4rem)]">Merak edilenler</Display>
        </div>
        <div className="border-t border-black/15">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-black/15">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-[18px] font-semibold tracking-tight sm:text-[20px] [&::-webkit-details-marker]:hidden">
                {q}
                <Plus aria-hidden className="size-5 shrink-0 transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="max-w-[40rem] pb-7 text-[16px] leading-relaxed text-black/65">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="relative overflow-hidden text-white" style={{ background: INK }}>
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8 lg:py-36">
        <Display className="text-[clamp(2.1rem,9.6vw,6.6rem)]">
          Salonunuzu
          <br />
          <span lang="en">Randivo</span>&apos;ya
          <br />
          <span style={{ color: LIME }}>taşıyın.</span>
        </Display>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <InviteButton />
          <Link href="/giris" className="inline-flex h-12 items-center rounded-full border border-white/20 px-6 text-[15px] font-medium transition hover:border-white/45">
            Hesabım var, giriş yap
          </Link>
        </div>
      </div>
      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 py-10 text-[14px] text-white/50 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png" alt="" width={24} height={24} className="size-6 rounded-[7px] ring-1 ring-white/20" />
            <span className="font-medium text-white/80">Randivo</span>
            <span>· Berber salonları için randevu sistemi</span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Yasal">
            <Link href="/yasal/aydinlatma" className="hover:text-white">Aydınlatma metni</Link>
            <Link href="/yasal/gizlilik" className="hover:text-white">Gizlilik</Link>
            <Link href="/yasal/kosullar" className="hover:text-white">Kullanım koşulları</Link>
            <span>© {new Date().getFullYear()} Randivo</span>
          </nav>
        </div>
      </footer>
    </section>
  );
}

export function Landing() {
  return (
    <div className={`${display.variable} bg-[#0a0a0a] antialiased`}>
      <a href="#ozellikler" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-black">
        İçeriğe geç
      </a>
      <Nav />
      <main>
        <Hero />
        <Marquee />
        <Problem />
        <Features />
        <CustomerView />
        <BarberView />
        <Start />
        <Trust />
        <Faq />
        <FinalCta />
      </main>
    </div>
  );
}
