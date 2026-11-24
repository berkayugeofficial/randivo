import Link from "next/link";
import { ArrowRight, CircleCheckBig, Hourglass } from "lucide-react";
import { billingState, loadLogs, loadOverview, loadTenants } from "@/lib/platform";
import { todayIn } from "@/lib/time";
import { systemChecks } from "@/lib/system-health";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { setTenantStatusAction } from "../actions";
import { Dot, levelToHealth } from "./parts";

export const metadata = { title: "Genel bakış" };

type Problem = { key: string; level: "bad" | "warn"; title: string; hint?: string; href?: string };

export default async function AdminHome() {
  const [checks, o, tenants, logs] = await Promise.all([systemChecks(), loadOverview(), loadTenants(), loadLogs(false, 50)]);
  const pending = tenants.filter((t) => t.status === "pending");
  const today = todayIn("Europe/Istanbul");
  const smsMonth = tenants.reduce((n, t) => n + t.smsMonth, 0);
  const pulse = `${o.tenantsActive} salon aktif · bugün ${o.apptsToday} randevu · bu ay ${smsMonth} SMS`;

  // Tek liste: sistemi ya da bir salonu calismaz hale getiren her sey
  const problems: Problem[] = [
    ...checks.filter((c) => c.level === "bad" || c.level === "warn").map((c) => ({
      key: c.key, level: c.level as "bad" | "warn", title: `${c.label}: ${c.value}`, hint: c.hint,
    })),
    ...logs.filter((l) => !l.tenantId).map((l) => ({
      key: l.id, level: levelToHealth(l.level) as "bad" | "warn", title: l.catalog.title,
      hint: `${l.count} kez · ${l.catalog.impact}`, href: `/yonetici/hatalar#${l.id}`,
    })),
    ...tenants.filter((t) => t.status === "active" && t.health.level !== "ok").map((t) => ({
      key: t.id, level: t.health.level as "bad" | "warn", title: t.name,
      hint: t.health.issues.map((i) => i.text).join(" · "), href: `/yonetici/salonlar#${t.slug}`,
    })),
    ...tenants.flatMap((t) => {
      const b = billingState(t.paidUntil, today);
      return t.status === "active" && b.state === "overdue"
        ? [{ key: "pay-" + t.id, level: "warn" as const, title: `${t.name}: ödemesi ${b.days} gün gecikti`, hint: "Ödeme alındıysa tarihini güncelleyin; alınmadıysa salonu askıya alabilirsiniz.", href: `/yonetici/salonlar#${t.slug}` }]
        : [];
    }),
  ].sort((a, b) => (a.level === b.level ? 0 : a.level === "bad" ? -1 : 1));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {problems.length === 0 ? (
        <div className="card flex items-center gap-4 p-5 sm:p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ok-soft text-ok"><CircleCheckBig className="size-6" /></span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Her şey çalışıyor</h1>
            <p className="mt-0.5 text-sm text-fg-3">{pulse}</p>
          </div>
        </div>
      ) : (
        <section className="card overflow-hidden">
          <header className="flex items-center gap-3 border-b border-line px-5 py-4">
            <Dot level={problems.some((p) => p.level === "bad") ? "bad" : "warn"} />
            <h1 className="text-lg font-semibold tracking-tight">{problems.length} sorun var</h1>
            <span className="ml-auto text-[13px] text-fg-3">{pulse}</span>
          </header>
          <ul className="divide-y divide-line">
            {problems.map((p) => {
              const body = (
                <>
                  <Dot level={p.level} className="mt-1.5" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.title}</p>
                    {p.hint && <p className="mt-0.5 text-[13px] text-fg-3">{p.hint}</p>}
                  </div>
                  {p.href && <ArrowRight className="mt-1 size-4 shrink-0 text-fg-3 transition group-hover:translate-x-0.5 group-hover:text-fg" />}
                </>
              );
              return (
                <li key={p.key}>
                  {p.href
                    ? <Link href={p.href} className="group flex items-start gap-3 px-5 py-3.5 transition hover:bg-surface-2/70">{body}</Link>
                    : <div className="flex items-start gap-3 px-5 py-3.5">{body}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="card overflow-hidden">
          <header className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
            <Hourglass className="size-4 text-warn" />
            <h2 className="text-[15px] font-semibold">Onay bekleyen salonlar</h2>
          </header>
          <ul className="divide-y divide-line">
            {pending.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="truncate text-[13px] text-fg-3">{t.ownerName} · {t.ownerEmail}</p>
                </div>
                <ActionForm action={setTenantStatusAction} quiet>
                  <input type="hidden" name="tenantId" value={t.id} />
                  <input type="hidden" name="status" value="active" />
                  <SubmitButton className="btn btn-primary btn-sm">Onayla</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-hidden">
        <header className="border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">Sistem</h2>
        </header>
        <ul className="divide-y divide-line">
          {checks.map((c) => (
            <li key={c.key} className="flex items-center gap-3 px-5 py-3">
              <Dot level={c.level} />
              <span className="flex-1 text-sm font-medium">{c.label}</span>
              <span className="truncate text-right text-[13px] text-fg-3">{c.value}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
