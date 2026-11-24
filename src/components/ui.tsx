import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, description, icon: Icon, actions, children, id, className }: {
  title: string; description?: string; icon?: LucideIcon; actions?: React.ReactNode; children: React.ReactNode; id?: string; className?: string;
}) {
  return (
    <section id={id} className={clsx("card scroll-mt-24", className)}>
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-2">
              <Icon className="size-4" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-fg-3">{description}</p>}
          </div>
        </div>
        {actions}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

const tones = {
  neutral: "bg-surface-2 text-fg-2",
  brand: "bg-brand-soft text-brand-strong",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  ai: "bg-ai-soft text-ai",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={clsx("chip", tones[tone], className)}>
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-fg-3">
        <Icon className="size-5" />
      </span>
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 max-w-xs text-sm text-fg-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const avatarHues = ["#2a78d6", "#1baf7a", "#eb6834", "#6250d6", "#e87ba4", "#008300", "#eda100", "#e34948"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const color = avatarHues[h % avatarHues.length];
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.36 }}
    >
      {initials || "?"}
    </span>
  );
}

export function StatCard({ label, value, sub, icon: Icon, tone = "neutral" }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: LucideIcon; tone?: Tone;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-fg-3">{label}</p>
        {Icon && (
          <span className={clsx("flex size-7 items-center justify-center rounded-lg", tones[tone])}>
            <Icon className="size-3.5" />
          </span>
        )}
      </div>
      <p className="tabular mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-xs text-fg-3">{sub}</p>}
    </div>
  );
}

export const tl = (cents: number, opts: { compact?: boolean } = {}) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency", currency: "TRY",
    maximumFractionDigits: cents % 100 === 0 || opts.compact ? 0 : 2,
    notation: opts.compact && cents >= 1_000_000 ? "compact" : "standard",
  }).format(cents / 100);
