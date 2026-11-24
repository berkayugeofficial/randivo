import { asc, eq, gt } from "drizzle-orm";
import { BellRing, Bot, CalendarOff, ChevronDown, KeyRound, Plus, Scissors, Store, Trash2, UserCog, Users } from "lucide-react";
import { withTenant } from "@/db/client";
import { services, staff, tenants, timeOff, users, workingHours } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { env } from "@/lib/env";
import { addDays, formatDayLong, localDay, minutesToHHMM, todayIn } from "@/lib/time";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Avatar, Badge, PageHeader, Section, tl } from "@/components/ui";
import {
  addServiceAction, addStaffAction, addTimeOffAction, addUserAction, deleteTimeOffAction, removeUserAction,
  revokeVoiceKeyAction, rotateVoiceKeyAction, saveHoursAction, saveReminderSettingsAction, toggleStaffAction, updateSalonAction, updateServiceAction,
} from "./actions";

export const metadata = { title: "Yönetim" };
const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const TABS = [
  { id: "salon", label: "Salon" },
  { id: "hizmetler", label: "Hizmetler" },
  { id: "berberler", label: "Berberler" },
  { id: "kapali", label: "Kapalı günler" },
  { id: "asistan", label: "Sesli asistan" },
  { id: "hatirlatma", label: "Hatırlatma" },
  { id: "hesaplar", label: "Hesaplar" },
];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ hosgeldin?: string }> }) {
  const user = await requireOwner();
  const welcome = (await searchParams).hosgeldin === "1";
  const data = await withTenant(user.tenantId, async (tx) => ({
    tenant: (await tx.select().from(tenants).where(eq(tenants.id, user.tenantId)))[0]!,
    services: await tx.select().from(services).orderBy(asc(services.name)),
    staff: await tx.select().from(staff).orderBy(asc(staff.createdAt)),
    hours: await tx.select().from(workingHours),
    timeOff: await tx.select().from(timeOff).where(gt(timeOff.endsAt, new Date())).orderBy(asc(timeOff.startsAt)),
    users: await tx.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).orderBy(asc(users.createdAt)),
  }));
  const tz = data.tenant.timezone;
  const today = todayIn(tz);
  const staffName = new Map(data.staff.map((s) => [s.id, s.name]));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Yönetim" description="Salon bilgileri, hizmetler, çalışma saatleri ve sesli asistan ayarları." />

      {welcome && (
        <div className="mb-5 rounded-2xl border border-brand/30 bg-brand-soft p-4 text-sm text-fg">
          <p className="font-semibold">Hoş geldiniz! Üç adımda hazırsınız:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-fg-2">
            <li>Hizmetlerinizi ve fiyatlarınızı ekleyin.</li>
            <li>Berberlerin çalışma saatlerini kontrol edin.</li>
            <li>Sesli asistan için sanal numaranızı girin ve bu cihazda bildirimleri açın.</li>
          </ol>
        </div>
      )}

      {/* Bolum gezintisi */}
      <nav className="no-scrollbar sticky top-14 z-10 -mx-4 mb-5 flex gap-1.5 overflow-x-auto bg-bg/85 px-4 py-2 backdrop-blur-xl lg:top-0 lg:mx-0 lg:px-0">
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} className="chip h-8 border border-line bg-surface px-3 text-[13px] text-fg-2 hover:border-line-strong hover:text-fg">
            {t.label}
          </a>
        ))}
      </nav>

      <div className="space-y-5">
        {/* ---------------- Salon ---------------- */}
        <Section id="salon" icon={Store} title="Salon ve telefon" description="Sesli asistan, müşterilerin aradığı sanal numaraya bağlanır.">
          <ActionForm action={updateSalonAction} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="name">Salon adı</label>
              <input className="input" id="name" name="name" defaultValue={data.tenant.name} required maxLength={120} />
            </div>
            <div>
              <label className="label" htmlFor="phoneNumber">Sanal numara</label>
              <input className="input tabular" id="phoneNumber" name="phoneNumber" type="tel" defaultValue={data.tenant.phoneNumber ?? ""} placeholder="+90 850 123 45 67" maxLength={32} />
            </div>
            <div>
              <label className="label" htmlFor="slotStepMin">Randevu aralığı</label>
              <select className="input" id="slotStepMin" name="slotStepMin" defaultValue={data.tenant.slotStepMin}>
                {[5, 10, 15, 20, 30, 60].map((v) => <option key={v} value={v}>{v} dakikada bir</option>)}
              </select>
            </div>
            <div className="sm:col-span-2"><SubmitButton>Kaydet</SubmitButton></div>
          </ActionForm>
        </Section>

        {/* ---------------- Hizmetler ---------------- */}
        <Section id="hizmetler" icon={Scissors} title="Hizmetler" description="Süre ve fiyatlar randevu ve kazanç hesaplarında kullanılır.">
          {data.services.length > 0 && (
            <ul className="-mx-4 -mt-4 mb-4 divide-y divide-line border-b border-line sm:-mx-5 sm:-mt-5">
              {data.services.map((s) => (
                <li key={s.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5 [&::-webkit-details-marker]:hidden">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <p className="text-xs text-fg-3">{s.durationMin} dakika</p>
                      </div>
                      {!s.active && <Badge>Pasif</Badge>}
                      <span className="tabular text-sm font-semibold">{tl(s.priceCents)}</span>
                      <ChevronDown className="size-4 text-fg-3 transition group-open:rotate-180" />
                    </summary>
                    <ActionForm action={updateServiceAction} className="grid grid-cols-2 gap-3 bg-surface-2 px-4 py-4 sm:grid-cols-4 sm:px-5">
                      <input type="hidden" name="id" value={s.id} />
                      <div className="col-span-2">
                        <label className="label">Hizmet adı</label>
                        <input className="input" name="name" defaultValue={s.name} required maxLength={120} />
                      </div>
                      <div>
                        <label className="label">Süre (dk)</label>
                        <input className="input tabular" name="durationMin" type="number" min={5} max={480} step={5} defaultValue={s.durationMin} required />
                      </div>
                      <div>
                        <label className="label">Fiyat (₺)</label>
                        <input className="input tabular" name="price" inputMode="decimal" defaultValue={(s.priceCents / 100).toString()} required />
                      </div>
                      <div className="col-span-2">
                        <label className="label">Durum</label>
                        <select className="input" name="active" defaultValue={s.active ? "1" : "0"}>
                          <option value="1">Aktif — randevu alınabilir</option>
                          <option value="0">Pasif — gizli</option>
                        </select>
                      </div>
                      <div className="col-span-2 flex items-end"><SubmitButton className="btn btn-primary w-full sm:w-auto">Değişiklikleri kaydet</SubmitButton></div>
                    </ActionForm>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addServiceAction} resetOnSuccess className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_6rem_7rem_auto] sm:items-end">
            <div className="col-span-2 sm:col-span-1">
              <label className="label" htmlFor="svc-name">Yeni hizmet</label>
              <input className="input" id="svc-name" name="name" placeholder="Saç kesimi" required maxLength={120} />
            </div>
            <div>
              <label className="label">Süre (dk)</label>
              <input className="input tabular" name="durationMin" type="number" min={5} max={480} step={5} defaultValue={30} required />
            </div>
            <div>
              <label className="label">Fiyat (₺)</label>
              <input className="input tabular" name="price" inputMode="decimal" placeholder="300" required />
            </div>
            <SubmitButton className="btn btn-secondary col-span-2 sm:col-span-1"><Plus className="size-4" />Ekle</SubmitButton>
          </ActionForm>
        </Section>

        {/* ---------------- Berberler ---------------- */}
        <Section id="berberler" icon={Users} title="Berberler ve çalışma saatleri" description="Boş saatler bu programa göre hesaplanır.">
          <ul className="-mx-4 -mt-4 mb-4 divide-y divide-line border-b border-line sm:-mx-5 sm:-mt-5">
            {data.staff.map((s) => {
              const hrs = new Map(data.hours.filter((h) => h.staffId === s.id).map((h) => [h.weekday, h]));
              const openDays = ORDER.filter((w) => hrs.has(w)).map((w) => SHORT[w]).join(", ");
              return (
                <li key={s.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5 [&::-webkit-details-marker]:hidden">
                      <Avatar name={s.name} size={34} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <p className="truncate text-xs text-fg-3">{openDays || "Çalışma günü yok"}</p>
                      </div>
                      {!s.active && <Badge>Pasif</Badge>}
                      <ChevronDown className="size-4 text-fg-3 transition group-open:rotate-180" />
                    </summary>
                    <div className="bg-surface-2 px-4 py-4 sm:px-5">
                      <ActionForm action={saveHoursAction} className="space-y-2">
                        <input type="hidden" name="staffId" value={s.id} />
                        {ORDER.map((w) => {
                          const h = hrs.get(w);
                          return (
                            <div key={w} className="grid grid-cols-[7.5rem_1fr_1fr] items-center gap-2">
                              <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <input type="checkbox" className="size-4 accent-[var(--brand)]" name={`open${w}`} defaultChecked={!!h} />
                                {DAYS[w]}
                              </label>
                              <input className="input tabular h-10" type="time" name={`start${w}`} defaultValue={minutesToHHMM(h?.startMin ?? 540)} aria-label={`${DAYS[w]} başlangıç`} />
                              <input className="input tabular h-10" type="time" name={`end${w}`} defaultValue={minutesToHHMM(Math.min(h?.endMin ?? 1200, 1439))} aria-label={`${DAYS[w]} bitiş`} />
                            </div>
                          );
                        })}
                        <div className="pt-2"><SubmitButton>Saatleri kaydet</SubmitButton></div>
                      </ActionForm>
                      <ActionForm action={toggleStaffAction} className="mt-3 border-t border-line pt-3">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="active" value={s.active ? "0" : "1"} />
                        <button className="btn btn-ghost btn-sm -ml-3" type="submit">{s.active ? "Pasif yap (randevu almasın)" : "Tekrar aktif yap"}</button>
                      </ActionForm>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          <ActionForm action={addStaffAction} resetOnSuccess className="flex items-end gap-2">
            <div className="flex-1">
              <label className="label" htmlFor="staff-name">Yeni berber</label>
              <input className="input" id="staff-name" name="name" required maxLength={120} placeholder="Ad soyad" />
            </div>
            <SubmitButton className="btn btn-secondary"><Plus className="size-4" />Ekle</SubmitButton>
          </ActionForm>
        </Section>

        {/* ---------------- Kapali gunler ---------------- */}
        <Section id="kapali" icon={CalendarOff} title="Kapalı günler ve izinler" description="Bu tarihlerde randevu verilmez; sesli asistan da bunu bilir.">
          {data.timeOff.length === 0 ? (
            <p className="-mt-1 mb-4 text-sm text-fg-3">Planlanmış kapalı gün yok.</p>
          ) : (
            <ul className="-mt-1 mb-4 space-y-2">
              {data.timeOff.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {formatDayLong(localDay(t.startsAt, tz), tz)}
                      {localDay(t.startsAt, tz) !== addDays(localDay(t.endsAt, tz), -1) && <> – {formatDayLong(addDays(localDay(t.endsAt, tz), -1), tz)}</>}
                    </p>
                    <p className="truncate text-xs text-fg-3">{t.staffId ? staffName.get(t.staffId) : "Tüm salon"}{t.reason && ` · ${t.reason}`}</p>
                  </div>
                  <ActionForm action={deleteTimeOffAction} confirm="Bu kapalı gün silinsin mi?" quiet>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="icon-btn size-9 text-bad hover:bg-bad-soft hover:text-bad" type="submit" aria-label="Sil"><Trash2 className="size-4" /></button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addTimeOffAction} resetOnSuccess className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Başlangıç</label>
              <input className="input" type="date" name="fromDay" min={today} defaultValue={today} required />
            </div>
            <div>
              <label className="label">Bitiş</label>
              <input className="input" type="date" name="toDay" min={today} defaultValue={today} required />
            </div>
            <div>
              <label className="label">Kim</label>
              <select className="input" name="staffId">
                <option value="">Tüm salon</option>
                {data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Açıklama</label>
              <input className="input" name="reason" maxLength={200} placeholder="Bayram tatili" />
            </div>
            <div className="col-span-2"><SubmitButton className="btn btn-secondary"><Plus className="size-4" />Kapalı gün ekle</SubmitButton></div>
          </ActionForm>
        </Section>

        {/* ---------------- Sesli asistan ---------------- */}
        <Section
          id="asistan"
          icon={Bot}
          title="Sesli asistan"
          description="Sanal numaranızı arayan müşterilere yapay zeka randevu verir."
          actions={data.tenant.voiceKeyHash && data.tenant.phoneNumber ? <Badge tone="ok">Hazır</Badge> : <Badge tone="warn">Kurulum bekliyor</Badge>}
        >
          <dl className="mb-4 divide-y divide-line rounded-xl border border-line text-sm">
            <Row label="Sanal numara">{data.tenant.phoneNumber ? <span className="tabular">{data.tenant.phoneNumber}</span> : <span className="text-warn">Girilmedi</span>}</Row>
            <Row label="API anahtarı">{data.tenant.voiceKeyHash ? <span className="text-ok">Tanımlı</span> : <span className="text-warn">Oluşturulmadı</span>}</Row>
            <Row label="Araç adresi"><code className="text-[13px] break-all">{env().APP_ORIGIN}/api/voice/tools</code></Row>
          </dl>
          <div className="flex flex-wrap gap-2">
            <ActionForm action={rotateVoiceKeyAction} confirm={data.tenant.voiceKeyHash ? "Eski anahtar geçersiz olacak. Devam edilsin mi?" : undefined}>
              <SubmitButton className="btn btn-secondary"><KeyRound className="size-4" />{data.tenant.voiceKeyHash ? "Anahtarı yenile" : "Anahtar oluştur"}</SubmitButton>
            </ActionForm>
            {data.tenant.voiceKeyHash && (
              <ActionForm action={revokeVoiceKeyAction} confirm="Sesli asistan erişimi kapatılsın mı?">
                <SubmitButton className="btn btn-danger">Erişimi kapat</SubmitButton>
              </ActionForm>
            )}
          </div>
          <p className="hint mt-3">Kurulum adımları, araç tanımları ve hazır Türkçe talimat: <code>docs/sesli-asistan.md</code></p>
        </Section>

        {/* ---------------- Hatirlatma aramalari ---------------- */}
        <Section
          id="hatirlatma"
          icon={BellRing}
          title="Randevu hatırlatma"
          description="Yapay zeka, randevudan önce müşteriyi arayıp hatırlatır; müşteri onaylayabilir veya iptal edebilir."
          actions={data.tenant.reminderEnabled ? <Badge tone="ok">Açık</Badge> : <Badge>Kapalı</Badge>}
        >
          <ActionForm action={saveReminderSettingsAction} className="grid gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3.5 py-3 sm:col-span-2">
              <input type="checkbox" name="enabled" defaultChecked={data.tenant.reminderEnabled} className="size-4 accent-[var(--brand)]" />
              <span className="text-sm font-medium">Hatırlatma aramalarını aç</span>
            </label>
            <div>
              <label className="label" htmlFor="hoursBefore">Ne zaman aransın</label>
              <select className="input" id="hoursBefore" name="hoursBefore" defaultValue={data.tenant.reminderHoursBefore}>
                {[2, 3, 4, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Randevudan {h} saat önce</option>)}
              </select>
            </div>
            <div>
              <span className="label">Arama yapılabilecek saatler</span>
              <div className="grid grid-cols-2 gap-2">
                <input className="input tabular" type="time" name="windowStart" defaultValue={minutesToHHMM(data.tenant.reminderWindowStartMin)} aria-label="Başlangıç" />
                <input className="input tabular" type="time" name="windowEnd" defaultValue={minutesToHHMM(Math.min(data.tenant.reminderWindowEndMin, 1439))} aria-label="Bitiş" />
              </div>
            </div>
            <div className="sm:col-span-2 rounded-xl bg-surface-2 p-3.5 text-[13px] text-fg-2">
              Giden arama için sesli AI platformunda (ör. Vapi) <b>ayrı bir hatırlatma asistanı</b> oluşturun ve sanal numaranızı ona bağlayın.
              Kurulum ve hazır Türkçe talimat: <code>docs/sesli-asistan.md</code> → “Hatırlatma aramaları”.
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="apiKey">Platform API anahtarı</label>
              <input className="input" id="apiKey" name="apiKey" type="password" autoComplete="off" maxLength={200}
                placeholder={data.tenant.outboundApiKeyEnc ? "•••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "Özel (private) API anahtarı"} />
              <p className="hint">Anahtar şifrelenerek saklanır ve bir daha gösterilmez.</p>
              {data.tenant.outboundApiKeyEnc && (
                <label className="mt-2 flex items-center gap-2 text-xs text-fg-3">
                  <input type="checkbox" name="clearKey" className="size-3.5" /> Kayıtlı anahtarı sil
                </label>
              )}
            </div>
            <div>
              <label className="label" htmlFor="assistantId">Hatırlatma asistanı kimliği</label>
              <input className="input" id="assistantId" name="assistantId" defaultValue={data.tenant.outboundAssistantId ?? ""} maxLength={100} autoComplete="off" />
            </div>
            <div>
              <label className="label" htmlFor="phoneNumberId">Numara kimliği (phone number ID)</label>
              <input className="input" id="phoneNumberId" name="phoneNumberId" defaultValue={data.tenant.outboundPhoneNumberId ?? ""} maxLength={100} autoComplete="off" />
            </div>
            <p className="hint sm:col-span-2 -mt-1">
              Arama yalnızca müşteri randevuyu hatırlatma süresinden önce aldıysa yapılır, ulaşılamazsa 45 dakika sonra bir kez daha denenir.
              “Beni aramayın” diyen müşteri bir daha aranmaz.
            </p>
            <div className="sm:col-span-2"><SubmitButton>Kaydet</SubmitButton></div>
          </ActionForm>
        </Section>

        {/* ---------------- Hesaplar ---------------- */}
        <Section id="hesaplar" icon={UserCog} title="Panel hesapları" description="Çalışanlar takvimi ve müşterileri görür; kazanç ve yönetim yalnızca sahiplere açıktır.">
          <ul className="-mx-4 -mt-4 mb-4 divide-y divide-line border-b border-line sm:-mx-5 sm:-mt-5">
            {data.users.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Avatar name={u.name} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.name}{u.id === user.userId && <span className="text-fg-3"> (siz)</span>}</p>
                  <p className="truncate text-xs text-fg-3">{u.email}</p>
                </div>
                <Badge tone={u.role === "owner" ? "brand" : "neutral"}>{u.role === "owner" ? "Sahip" : "Çalışan"}</Badge>
                {u.id !== user.userId && (
                  <ActionForm action={removeUserAction} confirm={`${u.name} hesabı silinsin mi?`} quiet>
                    <input type="hidden" name="id" value={u.id} />
                    <button className="icon-btn size-9 text-bad hover:bg-bad-soft hover:text-bad" type="submit" aria-label="Hesabı sil"><Trash2 className="size-4" /></button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
          <ActionForm action={addUserAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Ad soyad</label>
              <input className="input" name="name" required maxLength={120} />
            </div>
            <div>
              <label className="label">E-posta</label>
              <input className="input" name="email" type="email" required maxLength={200} autoComplete="off" />
            </div>
            <div>
              <label className="label">Geçici şifre</label>
              <input className="input" name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
            </div>
            <div>
              <label className="label">Yetki</label>
              <select className="input" name="role" defaultValue="staff">
                <option value="staff">Çalışan</option>
                <option value="owner">Sahip</option>
              </select>
            </div>
            <div className="sm:col-span-2"><SubmitButton className="btn btn-secondary"><Plus className="size-4" />Hesap ekle</SubmitButton></div>
          </ActionForm>
        </Section>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
      <dt className="shrink-0 text-fg-3">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}
