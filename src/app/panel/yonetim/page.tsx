import { and, asc, count, desc, eq, gt, gte, sql } from "drizzle-orm";
import { smsConfigured } from "@/lib/sms";
import { bookingLink } from "@/lib/booking-link";
import { SmsTiming } from "@/components/sms-timing";
import {
  Ban, BellRing, Bot, CalendarOff, ChevronDown, CircleCheck, Download, ExternalLink, Globe, KeyRound, Plus, Scissors, Store, Trash2, TriangleAlert, UserCog, Users,
} from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { schedulerHealth, type SchedulerHealth } from "@/lib/reminders";
import { withTenant } from "@/db/client";
import { appointments, blockedPhones, customers, services, staff, staffServiceShares, tenants, timeOff, users, workingHours } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { env, voiceRemindersEnabled } from "@/lib/env";
import { addDays, formatDayLong, localDay, minutesToHHMM, todayIn, zonedToUtc } from "@/lib/time";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PhoneInput } from "@/components/phone-input";
import { formatTrPhone } from "@/lib/phone-format";
import { salonImages } from "@/lib/salon-images";
import { SalonImagesEditor } from "./salon-images";
import { Avatar, Badge, PageHeader, Section, tl } from "@/components/ui";
import {
  addBlockedPhoneAction, addServiceAction, saveCommissionAction, addStaffAction, addTimeOffAction, addUserAction, deleteTimeOffAction, removeUserAction,
  removeBlockedPhoneAction, revokeVoiceKeyAction, rotateVoiceKeyAction, saveHoursAction, saveOnlineBookingAction, saveReminderSettingsAction, saveSmsSettingsAction, toggleStaffAction,
  updateSalonAction, updateServiceAction,
} from "./actions";

export const metadata = { title: "Yönetim" };
const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const TABS = [
  { id: "salon", label: "Salon" },
  { id: "online", label: "Online randevu" },
  { id: "hizmetler", label: "Hizmetler" },
  { id: "berberler", label: "Berberler" },
  { id: "kapali", label: "Kapalı günler" },
  { id: "engelli", label: "Engelli numaralar" },
  { id: "asistan", label: "Sesli asistan" },
  { id: "hatirlatma", label: "Hatırlatma" },
  { id: "hesaplar", label: "Hesaplar" },
  { id: "veriler", label: "Verilerim" },
];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ hosgeldin?: string }> }) {
  const user = await requireOwner();
  const welcome = (await searchParams).hosgeldin === "1";
  const data = await withTenant(user.tenantId, async (tx) => ({
    tenant: (await tx.select().from(tenants).where(eq(tenants.id, user.tenantId)))[0]!,
    services: await tx.select().from(services).orderBy(asc(services.name)),
    staff: await tx.select().from(staff).orderBy(asc(staff.createdAt)),
    hours: await tx.select().from(workingHours),
    shares: await tx.select().from(staffServiceShares),
    blocked: await tx
      .select({ phone: blockedPhones.phone, note: blockedPhones.note, createdAt: blockedPhones.createdAt, name: customers.name })
      .from(blockedPhones)
      .leftJoin(customers, eq(customers.phone, blockedPhones.phone))
      .orderBy(desc(blockedPhones.createdAt)),
    timeOff: await tx.select().from(timeOff).where(gt(timeOff.endsAt, new Date())).orderBy(asc(timeOff.startsAt)),
    users: await tx.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).orderBy(asc(users.createdAt)),
    smsThisMonth: (await tx
      .select({ n: count() })
      .from(appointments)
      .where(and(eq(appointments.smsStatus, "sent"), gte(appointments.smsLastAt, sql`date_trunc('month', now())`))))[0]?.n ?? 0,
  }));
  const [scheduler, images] = await Promise.all([schedulerHealth().catch(() => null), salonImages(data.tenant.slug)]);
  const bookingUrl = `${env().APP_ORIGIN}/s/${data.tenant.slug}`;
  const aiCalls = voiceRemindersEnabled();
  const smsReady = smsConfigured();
  // SMS onizlemesi icin gercek uzunlukta ornek baglanti (gercek bir randevuya ait degil)
  let sampleLink = `${env().APP_ORIGIN}/r/${"x".repeat(38)}`;
  try {
    sampleLink = bookingLink("00000000-0000-4000-8000-000000000000");
  } catch {
    // LINK_SECRET / APP_ENCRYPTION_KEY yoksa ayni uzunlukta yer tutucu kullanilir
  }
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
        <Section id="salon" icon={Store} title="Salon bilgileri" description="Ad, fotoğraflar, adres ve müşterilerin aradığı numara. Sesli asistan bu numaraya bağlanır.">
          <div className="mb-5 border-b border-line pb-5">
            <SalonImagesEditor cover={images.cover} logo={images.logo} />
          </div>
          <ActionForm action={updateSalonAction} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="name">Salon adı</label>
              <input className="input" id="name" name="name" defaultValue={data.tenant.name} required maxLength={120} />
            </div>
            <div>
              <label className="label" htmlFor="phoneNumber">Sanal numara</label>
              <PhoneInput id="phoneNumber" name="phoneNumber" defaultValue={data.tenant.phoneNumber} placeholder="(850) xxx xx xx" />
            </div>
            <div>
              <label className="label" htmlFor="slotStepMin">Randevu aralığı</label>
              <select className="input" id="slotStepMin" name="slotStepMin" defaultValue={data.tenant.slotStepMin}>
                {[5, 10, 15, 20, 30, 60].map((v) => <option key={v} value={v}>{v} dakikada bir</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="address">Adres</label>
              <textarea className="textarea" id="address" name="address" rows={2} maxLength={300} defaultValue={data.tenant.address ?? ""}
                placeholder="Örn. Atatürk Cad. No:12, Kadıköy / İstanbul" />
              <p className="hint">Online randevu sayfasında ve müşterinin randevu sayfasında &quot;Yol tarifi&quot; ile gösterilir.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="mapsUrl">Harita bağlantısı <span className="font-normal text-fg-3">(isteğe bağlı)</span></label>
              <input className="input" id="mapsUrl" name="mapsUrl" type="url" inputMode="url" maxLength={500} defaultValue={data.tenant.mapsUrl ?? ""}
                placeholder="https://maps.app.goo.gl/…" />
              <p className="hint">Google Haritalar&apos;da salonunuzu açıp &quot;Paylaş&quot; ile aldığınız bağlantı. Boş bırakırsanız adresten bulunur.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="googleReviewUrl">Google yorum bağlantısı <span className="font-normal text-fg-3">(isteğe bağlı)</span></label>
              <input className="input" id="googleReviewUrl" name="googleReviewUrl" type="url" inputMode="url" maxLength={500} defaultValue={data.tenant.googleReviewUrl ?? ""}
                placeholder="https://g.page/r/…/review" />
              <p className="hint">Google İşletme Profilinizde &quot;Yorum iste&quot; ya da &quot;Daha fazla yorum alın&quot; ile verilen bağlantı. Girilirse Hatırlatmalar sayfasında müşteriden yorum isteyebilirsiniz.</p>
            </div>
            <div className="sm:col-span-2"><SubmitButton>Kaydet</SubmitButton></div>
          </ActionForm>
        </Section>

        {/* ---------------- Online randevu ---------------- */}
        <Section
          id="online"
          icon={Globe}
          title="Online randevu sayfası"
          description="Müşterileriniz giriş yapmadan boş saatleri görüp randevu alır. Bağlantıyı Instagram, Google ve WhatsApp'ta paylaşın."
          actions={data.tenant.onlineBookingEnabled ? <Badge tone="ok">Açık</Badge> : <Badge>Kapalı</Badge>}
        >
          {data.tenant.onlineBookingEnabled && (
            <div className="mb-4 rounded-xl border border-line p-3.5">
              <p className="label mb-1.5">Randevu bağlantınız</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-surface-2 px-3 py-2 text-[13px]">{bookingUrl}</code>
                <CopyButton text={bookingUrl} className="btn-sm" />
                <a href={bookingUrl} target="_blank" rel="noopener" className="btn btn-secondary btn-sm"><ExternalLink className="size-3.5" />Aç</a>
              </div>
            </div>
          )}
          <ActionForm action={saveOnlineBookingAction} className="grid gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3.5 py-3 sm:col-span-2">
              <input type="checkbox" name="enabled" defaultChecked={data.tenant.onlineBookingEnabled} className="size-4 accent-[var(--brand)]" />
              <span className="text-sm font-medium">Online randevuyu aç</span>
            </label>
            <div>
              <label className="label" htmlFor="minNotice">En az ne kadar önceden</label>
              <select className="input" id="minNotice" name="minNotice" defaultValue={data.tenant.onlineMinNoticeMin}>
                {[[0, "Hemen"], [30, "30 dakika"], [60, "1 saat"], [120, "2 saat"], [240, "4 saat"], [720, "12 saat"], [1440, "1 gün"]].map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="maxDays">En fazla kaç gün ileriye</label>
              <select className="input" id="maxDays" name="maxDays" defaultValue={data.tenant.onlineMaxDays}>
                {[7, 14, 21, 30, 60].map((v) => <option key={v} value={v}>{v} gün</option>)}
              </select>
            </div>
            <p className="hint sm:col-span-2 -mt-1">
              Sadece aktif hizmetler, aktif berberler ve çalışma saatleri içindeki boş saatler gösterilir. Her online randevu için
              bildirim alırsınız; müşteri randevusunu kendisine verilen bağlantıdan başlangıçtan 1 saat öncesine kadar iptal edebilir.
            </p>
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
                      <ActionForm action={saveCommissionAction} className="mt-3 border-t border-line pt-3">
                        <input type="hidden" name="id" value={s.id} />
                        <p className="text-sm font-medium">Kazanç payı</p>
                        <p className="hint mt-0.5 mb-3">Berberin tamamlanan randevulardan aldığı yüzde. Kazanç raporunda berber payı ve salona kalan ayrı hesaplanır.</p>
                        <div className="flex items-end gap-2">
                          <div className="w-36">
                            <label className="label" htmlFor={`pct-${s.id}`}>Varsayılan (%)</label>
                            <input className="input tabular h-10" id={`pct-${s.id}`} name="pct" inputMode="numeric" maxLength={3} defaultValue={s.commissionPct ?? ""} placeholder="Yok" />
                          </div>
                        </div>
                        {data.services.filter((sv) => sv.active).length > 0 && (
                          <details className="mt-3 rounded-xl border border-line bg-surface">
                            <summary className="cursor-pointer list-none px-3.5 py-2.5 text-[13px] font-medium text-fg-2 [&::-webkit-details-marker]:hidden">
                              Hizmete göre farklı pay {(() => { const n = data.shares.filter((x) => x.staffId === s.id).length; return n ? <span className="text-fg-3">· {n} hizmet</span> : null; })()}
                            </summary>
                            <div className="space-y-2 border-t border-line px-3.5 py-3">
                              {data.services.filter((sv) => sv.active).map((sv) => {
                                const o = data.shares.find((x) => x.staffId === s.id && x.serviceId === sv.id);
                                return (
                                  <div key={sv.id} className="flex items-center gap-3">
                                    <label className="min-w-0 flex-1 truncate text-sm" htmlFor={`s-${s.id}-${sv.id}`}>{sv.name}</label>
                                    <input className="input tabular h-9 w-24" id={`s-${s.id}-${sv.id}`} name={`s_${sv.id}`} inputMode="numeric" maxLength={3}
                                      defaultValue={o?.pct ?? ""} placeholder={s.commissionPct != null ? `%${s.commissionPct}` : "—"} />
                                  </div>
                                );
                              })}
                              <p className="hint">Boş bırakılan hizmette varsayılan pay geçerlidir.</p>
                            </div>
                          </details>
                        )}
                        <div className="mt-3"><SubmitButton className="btn btn-secondary h-10">Payı kaydet</SubmitButton></div>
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

        {/* ---------------- Engelli numaralar ---------------- */}
        <Section id="engelli" icon={Ban} title="Engelli numaralar"
          description="Bu numaralar online sayfadan ve telefon asistanından randevu alamaz. Panelden siz yine de randevu verebilirsiniz.">
          {data.blocked.length === 0 ? (
            <p className="-mt-1 mb-4 text-sm text-fg-3">Engellenmiş numara yok.</p>
          ) : (
            <ul className="-mt-1 mb-4 space-y-2">
              {data.blocked.map((b) => (
                <li key={b.phone} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <span className="tabular">{b.phone.startsWith("+90") ? `+90 ${formatTrPhone(b.phone)}` : b.phone}</span>
                      {b.name && <span className="text-fg-3"> · {b.name}</span>}
                    </p>
                    <p className="truncate text-xs text-fg-3">{b.note ? `${b.note} · ` : ""}{formatDayLong(localDay(b.createdAt, tz), tz)}</p>
                  </div>
                  <ActionForm action={removeBlockedPhoneAction} confirm="Bu numaranın engeli kaldırılsın mı?" quiet>
                    <input type="hidden" name="phone" value={b.phone} />
                    <button className="btn btn-secondary btn-sm" type="submit">Kaldır</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addBlockedPhoneAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="blockPhone">Telefon</label>
              <PhoneInput id="blockPhone" name="phone" required autoComplete="off" />
            </div>
            <div>
              <label className="label" htmlFor="blockNote">Sebep <span className="font-normal text-fg-3">(sadece siz görürsünüz)</span></label>
              <input className="input" id="blockNote" name="note" maxLength={200} placeholder="3 kez gelmedi" />
            </div>
            <div className="sm:col-span-2"><SubmitButton className="btn btn-secondary"><Ban className="size-4" />Numarayı engelle</SubmitButton></div>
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

        {/* ---------------- Hatirlatma: SMS + WhatsApp (yapay zeka aramasi devre disi) ---------------- */}
        <Section
          id="hatirlatma"
          icon={BellRing}
          title="Randevu hatırlatma"
          description="Randevudan önce müşteriye kısa bir SMS gider; müşteri bağlantıdan onaylayabilir veya iptal edebilir."
          actions={data.tenant.smsReminderEnabled ? <Badge tone="ok">SMS açık</Badge> : <Badge>SMS kapalı</Badge>}
        >
          {data.tenant.smsReminderEnabled && <SchedulerStatus h={scheduler} />}
          {!smsReady && (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
              <TriangleAlert className="mt-px size-4 shrink-0" />
              SMS sağlayıcısı sunucuda ayarlı değil (NETGSM_USERNAME, NETGSM_PASSWORD, NETGSM_HEADER). Ayarlanana kadar SMS gönderilmez;
              geliştirme ortamında mesajlar sunucu konsoluna yazılır.
            </p>
          )}
          <ActionForm action={saveSmsSettingsAction} className="grid gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3.5 py-3 sm:col-span-2">
              <input type="checkbox" name="smsEnabled" defaultChecked={data.tenant.smsReminderEnabled} className="size-4 accent-[var(--brand)]" />
              <span className="min-w-0 flex-1 text-sm font-medium">Otomatik SMS hatırlatmasını aç</span>
              <span className="tabular shrink-0 text-xs text-fg-3">Bu ay {data.smsThisMonth} / {data.tenant.smsMonthlyLimit} SMS</span>
            </label>
            <SmsTiming
              initialHours={data.tenant.reminderHoursBefore}
              windowStart={minutesToHHMM(data.tenant.reminderWindowStartMin)}
              windowEnd={minutesToHHMM(Math.min(data.tenant.reminderWindowEndMin, 1439))}
              salonName={data.tenant.name}
              timezone={data.tenant.timezone}
              sampleLink={sampleLink}
            />
            <p className="hint sm:col-span-2 -mt-1">
              SMS yalnızca randevu hatırlatma süresinden önce alındıysa gönderilir. WhatsApp'tan kendiniz hatırlattığınız ya da müşterinin
              zaten onayladığı randevuya SMS gitmez. Aylık sınıra ulaşılınca o ay SMS gönderilmez.
            </p>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <SubmitButton>Kaydet</SubmitButton>
              <a href="/panel/hatirlatmalar" className="btn btn-secondary">WhatsApp ile hatırlat</a>
            </div>
          </ActionForm>

          {/* Yapay zeka aramasi: kod ve ayarlar duruyor, sunucu ayariyla acilir */}
          <details className="group mt-5 rounded-xl border border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-3 text-sm font-medium">
              <span>Yapay zeka ile arama {aiCalls ? "" : <span className="font-normal text-fg-3">· devre dışı</span>}</span>
              <ChevronDown className="size-4 text-fg-3 transition group-open:rotate-180" />
            </summary>
            <div className="border-t border-line p-3.5">
              {!aiCalls && (
                <p className="mb-4 rounded-xl bg-surface-2 p-3 text-[13px] text-fg-2">
                  Maliyet nedeniyle yapay zeka hatırlatma aramaları şu an kapalı; ayarlarınız saklanıyor. Sunucuda
                  <code> VOICE_REMINDERS_ENABLED=1</code> ile yeniden açılabilir.
                </p>
              )}
              <ActionForm action={saveReminderSettingsAction} className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="hoursBefore" value={data.tenant.reminderHoursBefore} />
                <input type="hidden" name="windowStart" value={minutesToHHMM(data.tenant.reminderWindowStartMin)} />
                <input type="hidden" name="windowEnd" value={minutesToHHMM(Math.min(data.tenant.reminderWindowEndMin, 1439))} />
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3.5 py-3 sm:col-span-2">
                  <input type="checkbox" name="enabled" defaultChecked={data.tenant.reminderEnabled} className="size-4 accent-[var(--brand)]" />
                  <span className="text-sm font-medium">Hatırlatma aramalarını aç</span>
                </label>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="apiKey">Platform API anahtarı</label>
                  <input className="input" id="apiKey" name="apiKey" type="password" autoComplete="off" maxLength={200}
                    placeholder={data.tenant.outboundApiKeyEnc ? "•••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "Özel (private) API anahtarı"} />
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
                <p className="hint sm:col-span-2 -mt-1">Kurulum: <code>docs/sesli-asistan.md</code> → “Hatırlatma aramaları”.</p>
                <div className="sm:col-span-2"><SubmitButton className="btn btn-secondary">Arama ayarlarını kaydet</SubmitButton></div>
              </ActionForm>
            </div>
          </details>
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

        {/* ---------------- Veriler (KVKK) ---------------- */}
        <Section id="veriler" icon={Download} title="Verilerim" description="Müşteri ve randevu kayıtlarınızın tamamını Excel olarak indirin.">
          <div className="flex flex-wrap items-center gap-3">
            <a href="/panel/disa-aktar" className="btn btn-secondary" download><Download className="size-4" />Excel olarak indir</a>
            <p className="text-[13px] text-fg-3">Kendi kaydınız için saklayabilirsiniz. Hesabınızı kapatmak isterseniz bize yazın; verileriniz kalıcı olarak silinir.</p>
          </div>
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

function agoText(d: Date) {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (min < 1) return "az önce";
  if (min < 60) return `${min} dk önce`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} saat önce` : `${Math.round(h / 24)} gün önce`;
}

/** Hatirlatma zamanlayicisi calisiyor mu? Durmussa aramalar yapilmaz; berberi uyar. */
function SchedulerStatus({ h }: { h: SchedulerHealth | null }) {
  if (!h) return null;
  if (!h.stale) {
    return (
      <p className="mb-4 flex items-center gap-2 rounded-xl bg-ok-soft px-3.5 py-2.5 text-[13px] text-ok">
        <CircleCheck className="size-4 shrink-0" />
        Zamanlayıcı çalışıyor · son kontrol {agoText(h.lastOkAt!)}
      </p>
    );
  }
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
      <TriangleAlert className="mt-px size-4 shrink-0" />
      <div>
        <p className="font-semibold">
          {h.lastOkAt ? `Zamanlayıcı ${agoText(h.lastOkAt)} çalıştı, o zamandan beri arama yapılmıyor.` : "Zamanlayıcı henüz hiç çalışmadı; hatırlatma aramaları yapılmıyor."}
        </p>
        <p className="mt-0.5 opacity-90">
          Sunucuda <code>/api/cron/reminders</code> adresinin 5 dakikada bir çağrıldığından emin olun (yerelde <code>npm run reminders</code>).
          {h.lastError && " Son çalışma hatayla bitti; sunucu kayıtlarına bakın."}
        </p>
      </div>
    </div>
  );
}
