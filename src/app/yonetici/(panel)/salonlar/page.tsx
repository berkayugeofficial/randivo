import Link from "next/link";
import clsx from "clsx";
import { ExternalLink, Store } from "lucide-react";
import { fmtDateTime, loadTenants, type PlatformTenant } from "@/lib/platform";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { EmptyState } from "@/components/ui";
import { setTenantStatusAction } from "../../actions";
import { Dot, healthText, statusPill } from "../parts";

export const metadata = { title: "Salonlar" };

const FILTERS = [
  { key: "", label: "Tümü" },
  { key: "sorunlu", label: "Sorunlu" },
  { key: "onay", label: "Onay bekleyen" },
  { key: "askida", label: "Askıda" },
] as const;

const match = (t: PlatformTenant, f: string) =>
  f === "sorunlu" ? t.status === "active" && t.health.level !== "ok"
  : f === "onay" ? t.status === "pending"
  : f === "askida" ? t.status === "suspended"
  : true;

export default async function AdminSalons({ searchParams }: { searchParams: Promise<{ filtre?: string }> }) {
  const f = (await searchParams).filtre ?? "";
  const all = await loadTenants();
  const list = all.filter((t) => match(t, f));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight">Salonlar</h1>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1">
          {FILTERS.map((x) => {
            const n = all.filter((t) => match(t, x.key)).length;
            const active = x.key === f;
            return (
              <Link
                key={x.key}
                href={x.key ? `/yonetici/salonlar?filtre=${x.key}` : "/yonetici/salonlar"}
                aria-current={active ? "page" : undefined}
                className={clsx("shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition", active ? "bg-surface text-fg shadow-card ring-1 ring-line" : "text-fg-3 hover:text-fg")}
              >
                {x.label} <span className="tabular text-fg-3">{n}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={Store}
          title={all.length === 0 ? "Henüz salon yok" : "Bu filtrede salon yok"}
          description={all.length === 0 ? "Davetler sayfasından bir link oluşturup berbere gönderin." : undefined}
        />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {list.map((t) => <SalonRow key={t.id} t={t} />)}
        </ul>
      )}
    </div>
  );
}

function SalonRow({ t }: { t: PlatformTenant }) {
  const level = t.status === "active" ? t.health.level : "off";
  const summary =
    t.status === "pending" ? "Onayınızı bekliyor"
    : t.status === "suspended" ? (t.statusNote ? `Askıda: ${t.statusNote}` : "Askıya alındı")
    : t.health.issues.length ? t.health.issues.map((i) => i.text).join(" · ")
    : healthText.ok;

  return (
    <li id={t.slug} className="scroll-mt-24">
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <Dot level={level} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">{t.name}</p>
            {statusPill(t.status)}
          </div>
          <p className={clsx("mt-0.5 truncate text-[13px]", t.status === "active" && t.health.level === "bad" ? "text-bad" : "text-fg-3")}>{summary}</p>
        </div>
        <Actions t={t} />
      </div>

      <details className="group border-t border-line/60 px-4 sm:px-5">
        <summary className="cursor-pointer list-none py-2 text-xs font-medium text-fg-3 hover:text-fg [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Ayrıntılar</span><span className="hidden group-open:inline">Gizle</span>
        </summary>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pb-4 text-[13px] sm:grid-cols-3">
          <Fact k="Sahip" v={t.ownerName ?? "-"} />
          <Fact k="E-posta" v={t.ownerEmail ?? "-"} />
          <Fact k="Kayıt" v={fmtDateTime(t.createdAt)} />
          <Fact k="Berber / hizmet" v={`${t.staffActive} / ${t.servicesActive}`} />
          <Fact k="Son 7 gün randevu" v={String(t.appts7d)} />
          <Fact k="SMS (7 gün)" v={t.smsEnabled ? `${t.smsSent7d} gitti${t.smsFailed7d ? `, ${t.smsFailed7d} gitmedi` : ""}` : "Kapalı"} />
        </dl>
      </details>
    </li>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-fg-3">{k}</dt>
      <dd className="tabular truncate font-medium">{v}</dd>
    </div>
  );
}

function Actions({ t }: { t: PlatformTenant }) {
  if (t.status !== "active") {
    return (
      <ActionForm action={setTenantStatusAction} quiet>
        <input type="hidden" name="tenantId" value={t.id} />
        <input type="hidden" name="status" value="active" />
        <SubmitButton className={clsx("btn btn-sm", t.status === "pending" ? "btn-primary" : "btn-secondary")}>
          {t.status === "pending" ? "Onayla" : "Yeniden aç"}
        </SubmitButton>
      </ActionForm>
    );
  }
  return (
    <div className="flex shrink-0 items-center gap-1">
      {t.onlineBooking && (
        <a href={`/s/${t.slug}`} target="_blank" rel="noopener noreferrer" className="icon-btn size-8" title="Online sayfayı aç" aria-label="Online sayfayı aç">
          <ExternalLink className="size-4" />
        </a>
      )}
      <details className="relative">
        <summary className="btn btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">Askıya al</summary>
        <ActionForm
          action={setTenantStatusAction}
          confirm={`${t.name} askıya alınsın mı? Paneli, online sayfası ve hatırlatmaları durur.`}
          className="absolute right-0 z-10 mt-2 w-72 space-y-3 rounded-xl border border-line bg-surface p-3 shadow-lg"
        >
          <input type="hidden" name="tenantId" value={t.id} />
          <input type="hidden" name="status" value="suspended" />
          <div>
            <label className="label" htmlFor={`note-${t.id}`}>Salona görünecek not</label>
            <textarea className="textarea" id={`note-${t.id}`} name="note" rows={2} maxLength={300} placeholder="İsteğe bağlı, örn. ödeme bekleniyor" />
          </div>
          <SubmitButton className="btn btn-danger btn-sm w-full">Askıya al</SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}
