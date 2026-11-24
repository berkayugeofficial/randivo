import Link from "next/link";
import clsx from "clsx";
import { CircleCheck, CircleCheckBig, History } from "lucide-react";
import { fmtDateTime, loadLogs, type PlatformLog } from "@/lib/platform";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { EmptyState } from "@/components/ui";
import { resolveLogAction } from "../../actions";
import { Dot, levelText, levelToHealth } from "../parts";

export const metadata = { title: "Hatalar" };

export default async function AdminLogs({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  const resolved = (await searchParams).durum === "cozulen";
  const logs = await loadLogs(resolved);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Hatalar</h1>
          <p className="mt-0.5 text-sm text-fg-3">Sadece bir şeyin çalışmasını engelleyen hatalar burada görünür.</p>
        </div>
        <Link href={resolved ? "/yonetici/hatalar" : "/yonetici/hatalar?durum=cozulen"} className="btn btn-ghost btn-sm">
          <History className="size-4" />{resolved ? "Açık hatalar" : "Çözülenler"}
        </Link>
      </div>

      {logs.length === 0 ? (
        <EmptyState
          icon={resolved ? History : CircleCheckBig}
          title={resolved ? "Çözülmüş hata yok" : "Açık hata yok"}
          description={resolved ? "Çözüldü dediğiniz hatalar 30 gün burada kalır." : "Uygulamanın çalışmasını engelleyen bir sorun görülmedi."}
        />
      ) : (
        <ul className="space-y-3">{logs.map((l) => <LogCard key={l.id} l={l} />)}</ul>
      )}
    </div>
  );
}

function LogCard({ l }: { l: PlatformLog }) {
  const detail = Object.entries(l.detail).filter(([, v]) => v !== null && v !== "");
  const open = !l.resolvedAt;
  return (
    <li id={l.id} className={clsx("card scroll-mt-24 overflow-hidden", open && l.level === "critical" && "ring-1 ring-bad/40")}>
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <Dot level={open ? levelToHealth(l.level) : "off"} className="mt-1.5" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{l.catalog.title}</h2>
          <p className="mt-0.5 text-[13px] text-fg-3">
            {levelText[l.level as keyof typeof levelText] ?? "Hata"} · {l.tenantName ?? "Tüm sistem"} · {l.count} kez · son {fmtDateTime(l.lastSeenAt)}
          </p>
          <p className="mt-2 text-sm text-fg-2">{l.catalog.impact}</p>
          <details className="mt-2 text-[13px]">
            <summary className="cursor-pointer text-fg-3 hover:text-fg">Teknik ayrıntı</summary>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-2 px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-fg-2">{l.message}</pre>
            {detail.length > 0 && (
              <p className="mt-1.5 font-mono text-[12px] text-fg-3">{detail.map(([k, v]) => `${k}: ${String(v)}`).join(" · ")}</p>
            )}
            <p className="mt-1.5 text-[12px] text-fg-3">İlk görülme: {fmtDateTime(l.firstSeenAt)} · kaynak: {l.source}</p>
          </details>
        </div>
        {open && (
          <ActionForm action={resolveLogAction} quiet>
            <input type="hidden" name="id" value={l.id} />
            <SubmitButton className="btn btn-secondary btn-sm"><CircleCheck className="size-4" />Çözüldü</SubmitButton>
          </ActionForm>
        )}
      </div>
      {open ? (
        <div className="border-t border-line bg-surface-2/50 px-4 py-3.5 sm:px-5 sm:pl-[46px]">
          <p className="text-[13px] font-semibold">Nasıl çözülür</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[13px] text-fg-2">
            {l.catalog.fix.map((s) => <li key={s}>{s}</li>)}
          </ol>
        </div>
      ) : (
        <p className="border-t border-line px-4 py-2.5 text-[12px] text-fg-3 sm:px-5 sm:pl-[46px]">
          Çözüldü: {fmtDateTime(l.resolvedAt!)}{l.resolvedByName ? ` · ${l.resolvedByName}` : ""}
        </p>
      )}
    </li>
  );
}
