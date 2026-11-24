import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Phone, PhoneCall, Trash2 } from "lucide-react";
import { withTenant } from "@/db/client";
import { PhoneInput } from "@/components/phone-input";
import { appointments, customers, services, staff } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatTime } from "@/lib/time";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Avatar, Badge, PageHeader, StatCard, tl, type Tone } from "@/components/ui";
import { deleteCustomerAction, setReminderOptOutAction, updateCustomerAction } from "../actions";
import { WhatsAppButton } from "@/components/contact-buttons";
import { greetingMessage } from "@/lib/whatsapp";

export const metadata = { title: "Müşteri" };

const STATUS: Record<string, [string, Tone]> = {
  booked: ["Bekliyor", "brand"], completed: ["Tamamlandı", "ok"], cancelled: ["İptal", "neutral"], no_show: ["Gelmedi", "warn"],
};

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const owner = user.role === "owner";

  const data = await withTenant(user.tenantId, async (tx) => {
    const [c] = await tx.select().from(customers).where(eq(customers.id, id));
    if (!c) return null;
    const history = await tx
      .select({
        id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, source: appointments.source,
        price: appointments.priceCents, service: services.name, staff: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .where(eq(appointments.customerId, id))
      .orderBy(desc(appointments.startsAt))
      .limit(50);
    return { c, history };
  });
  if (!data) notFound();
  const { c, history } = data;
  const completed = history.filter((h) => h.status === "completed");
  const fmt = (d: Date) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: user.timezone }).format(d);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/panel/musteriler" className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Müşteriler
      </Link>
      <div className="mb-5 flex items-center gap-4">
        <Avatar name={c.name} size={56} />
        <div className="min-w-0 flex-1">
          <PageHeader title={c.name} description={<span className="tabular">{c.phone.replace(/^\+90/, "0")}</span>} />
        </div>
        <div className="-mt-5 flex gap-2">
          <WhatsAppButton phone={c.phone} iconOnly className="size-11" text={greetingMessage({ name: c.name, salon: user.tenantName })} />
          <a href={`tel:${c.phone}`} className="btn btn-primary"><Phone className="size-4" /><span className="max-sm:hidden">Ara</span></a>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        <StatCard label="Ziyaret" value={completed.length} />
        <StatCard label="Gelmedi" value={history.filter((h) => h.status === "no_show").length} />
        {owner ? <StatCard label="Toplam" value={tl(completed.reduce((a, h) => a + h.price, 0))} /> : <StatCard label="Randevu" value={history.length} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <section className="card p-4 sm:p-5">
          <h2 className="mb-4 text-[15px] font-semibold">Bilgiler</h2>
          <ActionForm action={updateCustomerAction} className="space-y-4">
            <input type="hidden" name="id" value={c.id} />
            <div>
              <label className="label" htmlFor="name">Ad soyad</label>
              <input className="input" id="name" name="name" defaultValue={c.name} required maxLength={120} />
            </div>
            <div>
              <label className="label" htmlFor="phone">Telefon</label>
              {c.phone.startsWith("+90") ? (
                <PhoneInput id="phone" name="phone" defaultValue={c.phone} required />
              ) : (
                <input className="input tabular" id="phone" name="phone" type="tel" defaultValue={c.phone} required maxLength={32} />
              )}
            </div>
            <div>
              <label className="label" htmlFor="notes">Not</label>
              <textarea className="textarea" id="notes" name="notes" rows={3} defaultValue={c.notes ?? ""} maxLength={1000} />
            </div>
            <SubmitButton>Kaydet</SubmitButton>
          </ActionForm>
          <ActionForm action={setReminderOptOutAction} className="mt-5 border-t border-line pt-4">
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="optOut" value={c.reminderOptOut ? "0" : "1"} />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Otomatik hatırlatma</p>
                <p className="text-xs text-fg-3">{c.reminderOptOut ? "Müşteri istemiyor; bu numaraya hatırlatma SMS'i gönderilmez." : "Randevudan önce hatırlatma SMS'i gönderilir."}</p>
              </div>
              <button type="submit" className="btn btn-secondary btn-sm shrink-0">{c.reminderOptOut ? "Tekrar aç" : "Gönderilmesin"}</button>
            </div>
          </ActionForm>
          {owner && (
            <ActionForm
              action={deleteCustomerAction}
              confirm={history.length
                ? "Bu müşterinin kişisel bilgileri silinecek, bekleyen randevuları iptal edilecek (geçmiş randevular isimsiz kalır). Emin misiniz?"
                : "Müşteri kalıcı olarak silinsin mi?"}
              className="mt-5 border-t border-line pt-4"
            >
              <input type="hidden" name="id" value={c.id} />
              <button type="submit" className="btn btn-danger btn-sm"><Trash2 className="size-3.5" />Müşteriyi sil</button>
              <p className="hint">KVKK silme talebi için. Geçmiş randevular kazanç raporlarında isimsiz olarak kalır.</p>
            </ActionForm>
          )}
        </section>

        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-4 py-3.5 text-[15px] font-semibold sm:px-5">Randevu geçmişi</h2>
          {history.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-fg-3">Henüz randevu yok.</p>
          ) : (
            <ul className="divide-y divide-line">
              {history.map((h) => (
                <li key={h.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{h.service}</p>
                    <p className="tabular text-xs text-fg-3">{fmt(h.startsAt)} · {formatTime(h.startsAt, user.timezone)} · {h.staff}</p>
                  </div>
                  {h.source === "voice" && <Badge tone="ai" icon={PhoneCall}>AI</Badge>}
                  <Badge tone={STATUS[h.status]![1]}>{STATUS[h.status]![0]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
