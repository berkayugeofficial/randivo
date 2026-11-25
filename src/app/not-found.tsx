import Link from "next/link";

export const metadata = { title: "Sayfa bulunamadı" };

/** 404: tanitim sayfasinin siyah-beyaz diliyle, sade */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center bg-[#0a0a0a] px-6 text-white sm:px-16">
      <p className="mb-5 text-[12px] font-medium uppercase tracking-[0.18em] text-white/50">[ 404 ]</p>
      <h1 className="max-w-[14ch] text-[clamp(2.4rem,8vw,5.5rem)] font-black uppercase leading-[0.92] tracking-[-0.02em]">
        Bu koltuk boş.
      </h1>
      <p className="mt-6 max-w-[30rem] text-[17px] leading-relaxed text-white/65">
        Aradığınız sayfa yok ya da taşınmış. Bir salonun randevu linkini açtıysanız, linki salondan tekrar isteyin.
      </p>
      <div className="mt-9 flex flex-wrap gap-3">
        <Link href="/" className="inline-flex h-12 items-center rounded-full bg-[#dcf25a] px-6 text-[15px] font-semibold text-black">
          Ana sayfa
        </Link>
        <Link href="/giris" className="inline-flex h-12 items-center rounded-full border border-white/20 px-6 text-[15px] font-medium">
          Giriş yap
        </Link>
      </div>
    </main>
  );
}
