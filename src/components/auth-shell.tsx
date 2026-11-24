import { BellRing, CalendarCheck2, PhoneCall, Scissors, ShieldCheck } from "lucide-react";

const features = [
  { icon: PhoneCall, title: "Telefonu yapay zeka açar", text: "Müşteri arar, asistan boş saatleri kontrol edip randevuyu kendisi oluşturur." },
  { icon: BellRing, title: "Anında bildirim", text: "Her yeni randevu ve iptal telefonunuza bildirim olarak düşer." },
  { icon: CalendarCheck2, title: "Çakışma olmaz", text: "Aynı saate iki randevu sistem tarafından engellenir." },
  { icon: ShieldCheck, title: "Verileriniz güvende", text: "Her salonun verisi veritabanı seviyesinde ayrı tutulur." },
];

export function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      {/* Marka paneli (masaustu) */}
      <aside className="relative hidden overflow-hidden bg-[#0e0f12] p-12 text-white lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full opacity-40 blur-3xl"
          style={{ background: "radial-gradient(circle, #2a78d6 0%, transparent 65%)" }}
        />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-white text-[#0e0f12]">
            <Scissors className="size-5" />
          </span>
          <span className="text-lg font-semibold">Berber Randevu</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">
            Salonunuz için randevu, takvim ve telefon asistanı tek yerde.
          </h2>
          <ul className="mt-10 space-y-6">
            {features.map((f) => (
              <li key={f.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/8 ring-1 ring-white/10">
                  <f.icon className="size-5 text-[#8bb8f0]" />
                </span>
                <div>
                  <p className="font-medium">{f.title}</p>
                  <p className="mt-0.5 text-sm text-white/60">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-white/40">© {new Date().getFullYear()} Berber Randevu</p>
      </aside>

      {/* Form */}
      <main className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-xl bg-ink text-ink-fg">
              <Scissors className="size-5" />
            </span>
            <span className="text-lg font-semibold">Berber Randevu</span>
          </div>
          <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 mb-8 text-[15px] text-fg-3">{subtitle}</p>
          {children}
          <p className="mt-8 text-center text-sm text-fg-3">{footer}</p>
        </div>
      </main>
    </div>
  );
}
