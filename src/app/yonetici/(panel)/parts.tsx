import clsx from "clsx";
import type { LogLevel } from "@/lib/error-catalog";
import type { HealthLevel } from "@/lib/salon-health";
import type { CheckLevel } from "@/lib/system-health";

/** Yonetici paneli ortak kucuk parcalar */
type Level = HealthLevel | CheckLevel;

const dotColor: Record<Level, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", off: "bg-line-strong" };

/** Durum noktasi: yesil = calisiyor, sari = kismen, kirmizi = bozuk */
export function Dot({ level, className }: { level: Level; className?: string }) {
  return (
    <span aria-hidden className={clsx("relative inline-flex size-2.5 shrink-0 rounded-full", dotColor[level], className)}>
      {level === "bad" && <span className="absolute inset-0 animate-ping rounded-full bg-bad opacity-40" />}
    </span>
  );
}

export const healthText: Record<HealthLevel, string> = { ok: "Çalışıyor", warn: "Kısmen sorunlu", bad: "Çalışmıyor" };
export const levelText: Record<LogLevel, string> = { critical: "Kritik", error: "Hata" };
export const levelToHealth = (l: string): Level => (l === "critical" ? "bad" : "warn");

export function Pill({ tone, children }: { tone: "warn" | "bad" | "neutral" | "ok"; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "bad" && "bg-bad-soft text-bad",
        tone === "ok" && "bg-ok-soft text-ok",
        tone === "neutral" && "bg-surface-2 text-fg-2",
      )}
    >
      {children}
    </span>
  );
}

export const statusPill = (s: "pending" | "active" | "suspended") =>
  s === "pending" ? <Pill tone="warn">Onay bekliyor</Pill> : s === "suspended" ? <Pill tone="neutral">Askıda</Pill> : null;
