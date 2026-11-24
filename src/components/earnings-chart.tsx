"use client";
import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";

export type DayPoint = { day: string; amount: number; count: number };

const money = (c: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(c / 100);
const moneyAxis = (c: number) => {
  // Eksen etiketleri kisa tutulur (para birimi baslikta belirtilir): 0, 2.500, 5.000, 10B
  const v = c / 100;
  return v >= 10_000 ? `${(v / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}B` : v.toLocaleString("tr-TR");
};
const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { ...opts, timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));

/** Okunur eksen ust siniri: 1-2-2.5-5 x 10^n */
function niceMax(v: number) {
  if (v <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}

/**
 * Gunluk kazanc sutun grafigi (tek seri). Sutunlar 0 tabanindan buyur, uclari 4px yuvarlak.
 * Uzerine gelince / dokununca ipucu; tiklaninca o gune gider. Tablo gorunumu erisilebilirlik icin.
 */
export function EarningsChart({ data, selected, base }: { data: DayPoint[]; selected: string; base: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.amount)));
  const ticks = [0, max / 2, max];
  const peak = data.reduce((b, d, i) => (d.amount > (data[b]?.amount ?? 0) ? i : b), 0);
  const dense = data.length > 16;
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="relative h-56 sm:h-64">
        {/* Cizim alani: ustte 14% bosluk (etiketler icin), altta 24px gun etiketleri */}
        <div className="absolute top-0 right-0 bottom-6 left-12">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-[var(--chart-grid)]" style={{ bottom: `${(t / max) * 86}%` }}>
              <span className="tabular absolute -top-2 -left-12 w-10 text-right text-[11px] whitespace-nowrap text-fg-3">{moneyAxis(t)}</span>
            </div>
          ))}

          <div className="absolute inset-0 flex" onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => {
              const pct = (d.amount / max) * 86;
              const sel = d.day === selected;
              const showLabel = d.amount > 0 && (sel || i === peak);
              return (
                <Link
                  key={d.day}
                  href={`${base}?gun=${d.day}`}
                  scroll={false}
                  className="relative h-full flex-1 outline-none"
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  aria-label={`${dayLabel(d.day, { day: "numeric", month: "long" })}: ${money(d.amount)}, ${d.count} randevu`}
                >
                  {showLabel && hover === null && (
                    <span
                      className="tabular absolute left-1/2 z-[1] -translate-x-1/2 pb-1 text-[11px] font-semibold whitespace-nowrap text-fg-2"
                      style={{ bottom: `${pct}%` }}
                    >
                      {money(d.amount)}
                    </span>
                  )}
                  <span
                    className={clsx(
                      "absolute bottom-0 left-1/2 w-[62%] max-w-6 -translate-x-1/2 rounded-t-[4px] transition-[height,opacity] duration-300",
                      hover !== null && hover !== i ? "opacity-45" : "opacity-100",
                      d.amount === 0 && "bg-surface-3",
                    )}
                    style={{ height: d.amount > 0 ? `max(${pct}%, 3px)` : "2px", background: d.amount > 0 ? "var(--brand)" : undefined }}
                  />
                  {/* Gun etiketi (cizim alaninin altinda) */}
                  <span
                    className={clsx(
                      "tabular absolute -bottom-6 left-1/2 -translate-x-1/2 text-[11px] leading-6",
                      sel ? "font-semibold text-fg" : "text-fg-3",
                      dense && !sel && i % 3 !== (data.length - 1) % 3 && "max-sm:invisible",
                    )}
                  >
                    {dayLabel(d.day, { day: "numeric" })}
                  </span>
                  {sel && <span className="absolute -bottom-6 left-1/2 h-0.5 w-4 -translate-x-1/2 rounded-full bg-fg" aria-hidden />}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Ipucu */}
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-line bg-surface px-3 py-2 shadow-pop"
            style={{ left: `clamp(5rem, calc(3rem + (100% - 3rem) * ${(hover + 0.5) / data.length}), calc(100% - 5rem))` }}
            role="tooltip"
          >
            <p className="text-[11px] font-medium whitespace-nowrap text-fg-3">{dayLabel(h.day, { weekday: "long", day: "numeric", month: "long" })}</p>
            <p className="tabular mt-0.5 flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
              <span className="size-2 rounded-sm bg-brand" aria-hidden />
              {money(h.amount)}
            </p>
            <p className="text-[11px] whitespace-nowrap text-fg-3">{h.count} tamamlanan randevu</p>
          </div>
        )}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-[13px] text-fg-3 hover:text-fg">Tablo olarak göster</summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-line">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-surface-2 text-left text-fg-3">
              <tr><th className="px-3 py-2 font-medium">Gün</th><th className="px-3 py-2 text-right font-medium">Randevu</th><th className="px-3 py-2 text-right font-medium">Kazanç</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...data].reverse().map((d) => (
                <tr key={d.day} className={clsx(d.day === selected && "bg-brand-soft")}>
                  <td className="px-3 py-2">{dayLabel(d.day, { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="tabular px-3 py-2 text-right">{d.count}</td>
                  <td className="tabular px-3 py-2 text-right font-medium">{money(d.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
