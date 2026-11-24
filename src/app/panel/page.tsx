import Link from "next/link";
import clsx from "clsx";
import { and, asc, eq, gt, lt } from "drizzle-orm";
import {
  Ban, BellOff, BellRing, CalendarX2, Check, CheckCheck, ChevronLeft, ChevronRight, Globe, PhoneCall, PhoneMissed, PhoneOff, Plus, StickyNote, Undo2, UserX,
  type LucideIcon,
} from "lucide-react";
import { CallButton, WhatsAppButton } from "@/components/contact-buttons";
import { greetingMessage, reminderMessage } from "@/lib/whatsapp";
import { withTenant } from "@/db/client";
import { appointments, customers, services, staff } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { voiceRemindersEnabled } from "@/lib/env";
import { bookingLink } from "@/lib/booking-link";
import { addDays, formatDayLong, formatTime, isValidDay, localDay, todayIn, weekdayOf, zonedToUtc } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { DayPicker } from "@/components/day-picker";
import { Avatar, Badge, EmptyState, PageHeader, tl, type Tone } from "@/components/ui";
import { remindNowAction, setStatusAction } from "./actions";

// Yapay zeka hatirlatma aramasinin durumu
const REMINDER: Record<string, [string, Tone, LucideIcon]> = {
  calling: ["Aranıyor", "ai", PhoneCall],
  reached: ["Hatırlatıldı", "neutral", BellRing],
  confirmed: ["Onayladı", "ok", CheckCheck],
  cancelled: ["Telefonda iptal etti", "bad", PhoneOff],
  no_answer: ["Ulaşılamadı", "warn", PhoneMissed],
  failed: ["Arama başarısız", "warn", PhoneMissed],
  opted_out: ["Aranmak istemiyor", "neutral", BellOff],
};

export const metadata = { title: "Takvim" };

const STATUS: Record<string, { label: string; tone: Tone; bar: string }> = {
  booked: { label: "Bekliyor", tone: "brand", bar: "bg-brand" },
  completed: { label: "Tamamlandı", tone: "ok", bar: "bg-ok" },
  cancelled: { label: "İptal", tone: "neutral", bar: "bg-line-strong" },
  no_show: { label: "Gelmedi", tone: "warn", bar: "bg-warn" },
};
const SHORT_DAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ gun?: string; hata?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tz = user.timezone;
  const today = todayIn(tz);
  const day = sp.gun && isValidDay(sp.gun) ? sp.gun : today;
  // Haftanin pazartesisi
  const weekStart = addDays(day, -((weekdayOf(day) + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const { rows, staffRows, week } = await withTenant(user.tenantId, async (tx) => {
    const from = zonedToUtc(day, 0, tz);
    const to = zonedToUtc(addDays(day, 1), 0, tz);
    const rows = await tx
      .select({
        id: appointments.id, startsAt: appointments.startsAt, endsAt: appointments.endsAt, status: appointments.status,
        source: appointments.source, notes: appointments.notes, staffId: appointments.staffId, priceCents: appointments.priceCents,
        customerName: customers.name, customerPhone: customers.phone, serviceName: services.name,
        reminderStatus: appointments.reminderStatus, optOut: customers.reminderOptOut,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(lt(appointments.startsAt, to), gt(appointments.endsAt, from)))
      .orderBy(asc(appointments.startsAt));
    const staffRows = await tx.select({ id: staff.id, name: staff.name, active: staff.active }).from(staff).orderBy(asc(staff.createdAt));
    const week = await tx
      .select({ startsAt: appointments.startsAt })
      .from(appointments)
      .where(and(
        eq(appointments.status, "booked"),
        gt(appointments.startsAt, zonedToUtc(weekStart, 0, tz)),
        lt(appointments.startsAt, zonedToUtc(addDays(weekStart, 7), 0, tz)),
      ));
    return { rows, staffRows, week };
  });

  const perDay = new Map<string, number>();
  for (const w of week) perDay.set(localDay(w.startsAt, tz), (perDay.get(localDay(w.startsAt, tz)) ?? 0) + 1);
  const visibleStaff = staffRows.filter((s) => s.active || rows.some((r) => r.staffId === s.id));
  const active = rows.filter((r) => r.status !== "cancelled");
  const pending = rows.filter((r) => r.status === "booked");
  const earned = rows.filter((r) => r.status === "completed").reduce((a, r) => a + r.priceCents, 0);
  const owner = user.role === "owner";
  const now = new Date();
  const aiCalls = voiceRemindersEnabled();

  return (
    <div>
      {sp.hata === "yetki" && (
        <div className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Bu sayfayı görüntüleme yetkiniz yok.</div>
      )}
      <PageHeader
        title={day === today ? "Bugün" : formatDayLong(day, tz)}
        description={day === today ? formatDayLong(day, tz) : undefined}
        actions={
          <>
            {day !== today && <Link className="btn btn-secondary btn-sm" href="/panel">Bugün</Link>}
            <div className="flex items-center rounded-xl border border-line-strong bg-surface">
              <Link className="icon-btn size-9" href={`/panel?gun=${addDays(day, -7)}`} aria-label="Önceki hafta"><ChevronLeft className="size-4" /></Link>
              <DayPicker day={day} />
              <Link className="icon-btn size-9" href={`/panel?gun=${addDays(day, 7)}`} aria-label="Sonraki hafta"><ChevronRight className="size-4" /></Link>
            </div>
          </>
        }
      />

      {/* Hafta seridi */}
      <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-7 sm:px-0">
        {weekDays.map((d) => {
          const sel = d === day;
          const n = perDay.get(d) ?? 0;
          return (
            <Link
              key={d}
              href={`/panel?gun=${d}`}
              aria-current={sel ? "date" : undefined}
              className={clsx(
                "flex min-w-[3.25rem] flex-1 flex-col items-center gap-0.5 rounded-2xl border py-2.5 transition",
                sel ? "border-ink bg-ink text-ink-fg" : "border-line bg-surface hover:border-line-strong",
                d < today && !sel && "opacity-60",
              )}
            >
              <span className={clsx("text-[11px] font-medium uppercase", sel ? "opacity-70" : "text-fg-3")}>{SHORT_DAYS[weekdayOf(d)]}</span>
              <span className="tabular text-lg leading-6 font-semibold">{Number(d.slice(8))}</span>
              <span className={clsx("h-4 text-[10px] font-semibold", sel ? "opacity-80" : d === today ? "text-brand" : "text-fg-3")}>
                {n > 0 ? `${n} rnd` : d === today ? "bugün" : ""}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Gun ozeti */}
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        <MiniStat label="Randevu" value={String(active.length)} />
        <MiniStat label="Bekleyen" value={String(pending.length)} />
        {owner ? <MiniStat label="Kazanç" value={tl(earned)} href={`/panel/kazanc?gun=${day}`} /> : <MiniStat label="Tamamlanan" value={String(rows.filter((r) => r.status === "completed").length)} />}
      </div>

      <div className={clsx("grid gap-4", visibleStaff.length > 1 && "xl:grid-cols-2")}>
        {visibleStaff.map((s) => {
          const list = rows.filter((r) => r.staffId === s.id);
          return (
            <section key={s.id} className="card overflow-hidden">
              <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Avatar name={s.name} size={30} />
                  <h2 className="text-[15px] font-semibold">{s.name}</h2>
                </div>
                <span className="text-xs text-fg-3">{list.filter((r) => r.status !== "cancelled").length} randevu</span>
              </header>
              {list.length === 0 ? (
                <EmptyState
                  icon={CalendarX2}
                  title="Randevu yok"
                  description="Bu gün için kayıtlı randevu bulunmuyor."
                  action={<Link href={`/panel/randevu/yeni?gun=${day}`} className="btn btn-secondary btn-sm"><Plus className="size-4" />Randevu ekle</Link>}
                />
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((r) => {
                    const st = STATUS[r.status]!;
                    const dim = r.status === "cancelled";
                    return (
                      <li key={r.id} className="flex gap-3 px-4 py-3.5">
                        <div className="w-12 shrink-0 pt-0.5 text-right">
                          <p className={clsx("tabular text-[15px] font-semibold", dim && "text-fg-3 line-through")}>{formatTime(r.startsAt, tz)}</p>
                          <p className="tabular text-xs text-fg-3">{formatTime(r.endsAt, tz)}</p>
                        </div>
                        <span className={clsx("w-1 shrink-0 rounded-full", st.bar)} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className={clsx("truncate font-medium", dim && "text-fg-3")}>{r.customerName}</p>
                              <p className="truncate text-[13px] text-fg-3">
                                {r.serviceName}{owner && <> · <span className="tabular">{tl(r.priceCents)}</span></>}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <Badge tone={st.tone}>{st.label}</Badge>
                              {r.source === "voice" && <Badge tone="ai" icon={PhoneCall}>AI</Badge>}
                              {r.source === "web" && <Badge tone="brand" icon={Globe}>Online</Badge>}
                              {r.reminderStatus && REMINDER[r.reminderStatus] && (
                                <Badge tone={REMINDER[r.reminderStatus]![1]} icon={REMINDER[r.reminderStatus]![2]}>{REMINDER[r.reminderStatus]![0]}</Badge>
                              )}
                            </div>
                          </div>
                          {r.notes && (
                            <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-fg-2">
                              <StickyNote className="mt-0.5 size-3.5 shrink-0 text-fg-3" />{r.notes}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <CallButton phone={r.customerPhone} />
                            <WhatsAppButton
                              phone={r.customerPhone}
                              iconOnly
                              className="size-9"
                              text={r.status === "booked" && r.startsAt > now
                                ? reminderMessage({ name: r.customerName, salon: user.tenantName, dayLong: formatDayLong(localDay(r.startsAt, tz), tz), time: formatTime(r.startsAt, tz), service: r.serviceName, link: safeLink(r.id) })
                                : greetingMessage({ name: r.customerName, salon: user.tenantName })}
                            />
                            {aiCalls && r.status === "booked" && r.startsAt.getTime() > now.getTime() + 15 * 60_000 && !r.optOut && r.reminderStatus !== "confirmed" && (
                              <ActionForm action={remindNowAction} confirm={`${r.customerName} yapay zeka ile aranıp randevusu hatırlatılsın mı?`}>
                                <input type="hidden" name="id" value={r.id} />
                                <button type="submit" className="btn btn-secondary btn-sm"><BellRing className="size-3.5 text-ai" />AI ile hatırlat</button>
                              </ActionForm>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {r.status === "booked" ? (
                              <>
                                <StatusButton id={r.id} status="completed" label="Tamamlandı" icon={<Check className="size-3.5" />} className="btn-brand" />
                                <StatusButton id={r.id} status="no_show" label="Gelmedi" icon={<UserX className="size-3.5" />} />
                                <StatusButton id={r.id} status="cancelled" label="İptal" icon={<Ban className="size-3.5" />} confirm="Randevu iptal edilsin mi?" className="btn-danger" />
                              </>
                            ) : (
                              <StatusButton id={r.id} status="booked" label="Geri al" icon={<Undo2 className="size-3.5" />} className="btn-ghost" />
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Musteri randevu baglantisi; imza anahtari yoksa baglantisiz mesaj gider */
function safeLink(id: string): string | undefined {
  try {
    return bookingLink(id);
  } catch {
    return undefined;
  }
}

function MiniStat({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <>
      <p className="text-xs font-medium text-fg-3">{label}</p>
      <p className="tabular mt-1 truncate text-lg font-semibold tracking-tight sm:text-xl">{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="card px-3.5 py-3 transition hover:border-line-strong">{body}</Link>
  ) : (
    <div className="card px-3.5 py-3">{body}</div>
  );
}

function StatusButton({ id, status, label, icon, confirm, className = "btn-secondary" }: {
  id: string; status: string; label: string; icon: React.ReactNode; confirm?: string; className?: string;
}) {
  return (
    <ActionForm action={setStatusAction} confirm={confirm} quiet>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" className={clsx("btn btn-sm", className)}>{icon}{label}</button>
    </ActionForm>
  );
}
