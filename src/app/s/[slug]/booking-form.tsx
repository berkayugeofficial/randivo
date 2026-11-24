"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Clock, LoaderCircle, Moon, Sun, Sunset } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Avatar } from "@/components/ui";
import { publicBookAction, publicSlotsAction } from "./actions";

type Svc = { id: string; name: string; durationMin: number; priceCents: number };
type Staff = { id: string; name: string };

const fmtPrice = (c: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: c % 100 === 0 ? 0 : 2 }).format(c / 100);
const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="mb-3.5 flex items-center gap-2.5 text-[15px] font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs text-fg-2">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function PublicBookingForm({ slug, services, staff, days, today }: {
  slug: string; services: Svc[]; staff: Staff[]; days: string[]; today: string;
}) {
  const [serviceId, setServiceId] = useState(services.length === 1 ? services[0]!.id : "");
  const [staffId, setStaffId] = useState("");
  const [day, setDay] = useState(days[0]!);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const svc = services.find((s) => s.id === serviceId);
  const multiStaff = staff.length > 1;
  const n = (i: number) => (multiStaff ? i : i - 1);

  useEffect(() => {
    if (!serviceId || !day) return;
    setTime("");
    startLoading(async () => {
      const r = await publicSlotsAction({ slug, day, serviceId, staffId });
      if (r.ok) { setTimes(r.times); setError(null); }
      else { setTimes([]); setError(r.error); }
    });
  }, [slug, serviceId, staffId, day]);

  const groups = useMemo(() => {
    const g = [
      { label: "Sabah", icon: Sun, items: [] as string[] },
      { label: "Öğleden sonra", icon: Sunset, items: [] as string[] },
      { label: "Akşam", icon: Moon, items: [] as string[] },
    ];
    for (const t of times ?? []) {
      const h = Number(t.slice(0, 2));
      g[h < 12 ? 0 : h < 17 ? 1 : 2]!.items.push(t);
    }
    return g.filter((x) => x.items.length);
  }, [times]);

  return (
    <ActionForm action={publicBookAction} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="time" value={time} />
      {/* Bot tuzagi: ekran disinda, klavye ve ekran okuyucudan gizli */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Web siteniz<input name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>

      <Step n={1} title="Hizmet seçin">
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setServiceId(s.id)}
              aria-pressed={serviceId === s.id}
              className={clsx(
                "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                serviceId === s.id ? "border-ink bg-surface-2 ring-1 ring-ink" : "border-line hover:border-line-strong",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{s.name}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-fg-3"><Clock className="size-3" />{s.durationMin} dk</span>
              </span>
              {s.priceCents > 0 && <span className="tabular text-sm font-semibold">{fmtPrice(s.priceCents)}</span>}
            </button>
          ))}
        </div>
      </Step>

      {multiStaff && (
        <Step n={2} title="Berber">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
            {[{ id: "", name: "Fark etmez" }, ...staff].map((s) => (
              <button
                key={s.id || "any"}
                type="button"
                onClick={() => setStaffId(s.id)}
                aria-pressed={staffId === s.id}
                className={clsx(
                  "flex shrink-0 items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-sm transition",
                  staffId === s.id ? "border-ink bg-ink text-ink-fg" : "border-line hover:border-line-strong",
                  !s.id && "pl-3.5",
                )}
              >
                {s.id && <Avatar name={s.name} size={26} />}
                {s.name}
              </button>
            ))}
          </div>
        </Step>
      )}

      <Step n={n(3)} title="Gün ve saat">
        <div className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          {days.map((d) => {
            const sel = d === day;
            const wd = new Date(d + "T12:00:00Z").getUTCDay();
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDay(d)}
                aria-pressed={sel}
                aria-label={dayLabel(d)}
                className={clsx(
                  "flex w-12 shrink-0 flex-col items-center rounded-xl border py-2 transition",
                  sel ? "border-ink bg-ink text-ink-fg" : "border-line hover:border-line-strong",
                )}
              >
                <span className={clsx("text-[10px] font-medium uppercase", sel ? "opacity-70" : "text-fg-3")}>{d === today ? "Bugün" : SHORT[wd]}</span>
                <span className="tabular text-base font-semibold">{Number(d.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <p className="mb-3 text-[13px] font-medium capitalize text-fg-2">{dayLabel(day)}</p>

        {!serviceId ? (
          <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-fg-3">Boş saatleri görmek için önce bir hizmet seçin.</p>
        ) : loading ? (
          <p className="flex items-center gap-2 py-6 text-sm text-fg-3"><LoaderCircle className="size-4 animate-spin" />Boş saatler yükleniyor…</p>
        ) : error ? (
          <p className="py-4 text-sm text-bad">{error}</p>
        ) : times && times.length === 0 ? (
          <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-fg-3">Bu gün için boş saat yok. Başka bir gün seçin.</p>
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.label}>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-3"><g.icon className="size-3.5" />{g.label}</p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {g.items.map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => setTime(t)}
                      aria-pressed={time === t}
                      className={clsx(
                        "tabular h-10 rounded-lg border text-sm font-medium transition",
                        time === t ? "border-brand bg-brand text-white" : "border-line hover:border-brand hover:text-brand",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Step>

      <Step n={n(4)} title="Bilgileriniz">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="customerName">Ad soyad</label>
            <input id="customerName" name="customerName" className="input" required minLength={2} maxLength={120} autoComplete="name" />
          </div>
          <div>
            <label className="label" htmlFor="customerPhone">Cep telefonu</label>
            <input id="customerPhone" name="customerPhone" type="tel" inputMode="tel" className="input tabular" required maxLength={32}
              placeholder="0532 123 45 67" autoComplete="tel" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">Not <span className="font-normal text-fg-3">(isteğe bağlı)</span></label>
            <textarea id="notes" name="notes" className="textarea" rows={2} maxLength={300} placeholder="Örn. sakal da düzeltilecek" />
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-fg-2 sm:col-span-2">
            <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
            <span>
              Adımın ve telefon numaramın randevumun oluşturulması, hatırlatılması ve gerektiğinde benimle iletişim kurulması için
              salon tarafından işlenmesini kabul ediyorum.
            </span>
          </label>
        </div>
      </Step>

      <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-10">
        <div className="card flex items-center justify-between gap-3 p-3 shadow-pop">
          <div className="min-w-0 pl-1">
            <p className="truncate text-sm font-semibold">{svc?.name ?? "Hizmet seçin"}</p>
            <p className="tabular truncate text-xs text-fg-3">
              {time ? `${dayLabel(day)} · ${time}` : "Saat seçilmedi"}{svc && svc.priceCents > 0 ? ` · ${fmtPrice(svc.priceCents)}` : ""}
            </p>
          </div>
          <SubmitButton className="btn btn-primary shrink-0">Randevu al</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
