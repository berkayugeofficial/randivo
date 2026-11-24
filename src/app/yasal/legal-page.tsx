import Link from "next/link";
import { Scissors } from "lucide-react";
import { legalInfo } from "@/lib/legal";

/** Yasal metin sayfalari icin sade, okunakli yerlesim */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  const l = legalInfo();
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-5 py-4">
          <span className="flex size-8 items-center justify-center rounded-lg bg-ink text-ink-fg"><Scissors className="size-4" /></span>
          <span className="font-semibold">{l.brand}</span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-fg-3">Son güncelleme: {l.updated}</p>
        <div className="legal mt-6 space-y-4 text-[15px] leading-relaxed text-fg-2 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-fg">
          {children}
        </div>
        <nav className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm text-fg-3">
          <Link href="/yasal/aydinlatma" className="hover:text-fg">Müşteri aydınlatma metni</Link>
          <Link href="/yasal/gizlilik" className="hover:text-fg">Gizlilik politikası</Link>
          <Link href="/yasal/kosullar" className="hover:text-fg">Kullanım koşulları</Link>
        </nav>
      </main>
    </div>
  );
}

/** Kucuk yasal baglanti satiri (giris, online randevu sayfalari altinda) */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <p className={`flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-fg-3 ${className}`}>
      <Link href="/yasal/aydinlatma" className="hover:text-fg hover:underline">Aydınlatma metni</Link>
      <Link href="/yasal/gizlilik" className="hover:text-fg hover:underline">Gizlilik</Link>
      <Link href="/yasal/kosullar" className="hover:text-fg hover:underline">Kullanım koşulları</Link>
    </p>
  );
}
