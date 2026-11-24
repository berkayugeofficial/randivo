import Link from "next/link";
import clsx from "clsx";
import { ExternalLink, Store } from "lucide-react";
import { addMonths, billingState, fmtDateTime, fmtDay, loadTenants, type PlatformTenant } from "@/lib/platform";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { EmptyState } from "@/components/ui";
import { deleteTenantAction, setPaidUntilAction, setTenantStatusAction } from "../../actions";
import { todayIn } from "@/lib/time";
import { OwnerResetLink } from "./reset-link";
import { Dot, healthText, Pill, statusPill } from "../parts";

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
  const today = todayIn("Europe/Istanbul");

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
          {list.map((t) => <SalonRow key={t.id} t={t} today={today} />)}
        </ul>
      )}
    </div>
  );
}

function SalonRow({ t, today }: { t: PlatformTenant; today: string }) {
  const level = t.status === "active" ? t.health.level : "off";
  const bill = billingState(t.paidUntil, today);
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
            {bill.state === "overdue" && <Pill tone="bad">Ödeme {bill.days} gün gecikti</Pill>}
            {bill.state === "soon" && <Pill tone="warn">Ödeme {bill.days === 0 ? "bugün" : `${bill.days} gün sonra`}</Pill>}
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
          <Fact k="SMS (bu ay / 7 gün)" v={t.smsEnabled ? `${t.smsMonth} / ${t.smsSent7d}${t.smsFailed7d ? `, ${t.smsFailed7d} gitmedi` : ""}` : "Kapalı"} />
          <Fact k="Koşullar" v={t.termsAcceptedAt ? `Kabul: ${fmtDateTime(t.termsAcceptedAt)}` : "Kayıt yok"} />
          <Fact k="Abonelik" v={t.paidUntil ? `${fmtDay(t.paidUntil)} tarihine kadar` : "Takip edilmiyor"} />
        </dl>
        <Billing t={t} today={today} />
        <div className="border-t border-line/60 py-3"><OwnerResetLink tenantId={t.id} /></div>
        {t.status === "suspended" && <DeleteSalon t={t} />}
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

/** Odeme alininca: bitis tarihinden (gecmisse bugunden) itibaren +1 ay / +1 yil; ya da elle tarih */
function Billing({ t, today }: { t: PlatformTenant; today: string }) {
  const base = t.paidUntil && t.paidUntil > today ? t.paidUntil : today;
  const quick = [["+1 ay", addMonths(base, 1)], ["+1 yıl", addMonths(base, 12)]] as const;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line/60 py-3">
      <span className="mr-1 text-[13px] font-medium">Ödeme alındı:</span>
      {quick.map(([label, until]) => (
        <ActionForm key={label} action={setPaidUntilAction} quiet>
          <input type="hidden" name="tenantId" value={t.id} />
          <input type="hidden" name="until" value={until} />
          <SubmitButton className="btn btn-secondary btn-sm">{label}</SubmitButton>
        </ActionForm>
      ))}
      <ActionForm action={setPaidUntilAction} quiet className="flex items-center gap-2">
        <input type="hidden" name="tenantId" value={t.id} />
        <input type="date" name="until" defaultValue={t.paidUntil ?? ""} className="input h-8 w-auto py-0 text-[13px]" aria-label="Ödeme bitiş tarihi" />
        <SubmitButton className="btn btn-ghost btn-sm">Kaydet</SubmitButton>
      </ActionForm>
    </div>
  );
}

/** KVKK silme talebi: sadece askidaki salon, kisa adi yazilarak */
function DeleteSalon({ t }: { t: PlatformTenant }) {
  return (
    <ActionForm
      action={deleteTenantAction}
      confirm={`${t.name} ve tüm müşteri/randevu verileri kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`}
      className="space-y-2 border-t border-line/60 py-3"
    >
      <input type="hidden" name="tenantId" value={t.id} />
      <p className="text-[13px] text-fg-2">
        <b className="text-bad">Kalıcı olarak sil.</b> Salonun tüm verileri silinir, geri alınamaz. Onaylamak için kısa adı yazın: <code className="font-mono">{t.slug}</code>
      </p>
      <div className="flex gap-2">
        <input name="confirm" className="input h-9 max-w-[220px] text-[13px]" placeholder={t.slug} autoComplete="off" aria-label="Salonun kısa adı" />
        <SubmitButton className="btn btn-danger btn-sm">Kalıcı olarak sil</SubmitButton>
      </div>
    </ActionForm>
  );
}
