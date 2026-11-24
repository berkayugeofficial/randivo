"use client";
import { useMemo } from "react";
import clsx from "clsx";
import { LoaderCircle, Moon, Sun, Sunset } from "lucide-react";

const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
export const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));

/** "YYYY-MM-DD" + n gun */
export function addDays(day: string, n: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Numarali form adimi (kart) */
export function Step({ n, title, children, aside }: { n: number; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs text-fg-2">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "Elle saat gir": calisma saatleri disinda da randevu (panel) */
export function ManualTime({ time, onTime }: { time: string; onTime: (t: string) => void }) {
  return (
    <div className="max-w-[200px]">
      <input name="time" type="time" className="input" step={300} value={time} onChange={(e) => onTime(e.target.value)} required aria-label="Saat" />
      <p className="hint">Çalışma saatleri dışında da randevu verebilirsiniz; çakışma yine kontrol edilir.</p>
    </div>
  );
}

/** Gun seridi (yatay kaydirilir) */
export function DayStrip({ days, today, day, onDay }: { days: string[]; today: string; day: string; onDay: (d: string) => void }) {
  return (
    <div className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      {days.map((d) => {
        const sel = d === day;
        const wd = new Date(d + "T12:00:00Z").getUTCDay();
        return (
          <button
            key={d}
            type="button"
            onClick={() => onDay(d)}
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
  );
}

/** Bos saatler: sabah / ogleden sonra / aksam gruplari */
export function TimeGrid({ times, loading, error, time, onTime, placeholder }: {
  times: string[] | null; loading: boolean; error: string | null; time: string; onTime: (t: string) => void;
  /** Saat gosterilemiyorsa (or. once hizmet secilmeli) gosterilecek metin */
  placeholder?: string;
}) {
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

  if (placeholder) return <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-fg-3">{placeholder}</p>;
  if (loading) return <p className="flex items-center gap-2 py-6 text-sm text-fg-3"><LoaderCircle className="size-4 animate-spin" />Boş saatler yükleniyor…</p>;
  if (error) return <p className="py-4 text-sm text-bad">{error}</p>;
  if (times && times.length === 0) {
    return <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-fg-3">Bu gün için boş saat yok. Başka bir gün seçin.</p>;
  }
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-3"><g.icon className="size-3.5" />{g.label}</p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {g.items.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => onTime(t)}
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
  );
}
