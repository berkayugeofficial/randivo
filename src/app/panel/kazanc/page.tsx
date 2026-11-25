import Link from "next/link";
import clsx from "clsx";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { CalendarCheck2, ChevronLeft, ChevronRight, Hourglass, PhoneCall, TrendingDown, TrendingUp, UserX, Wallet } from "lucide-react";
import { withTenant } from "@/db/client";
import { appointments, services, staff } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { addDays, formatDayLong, isValidDay, todayIn, zonedToUtc } from "@/lib/time";
import { DayPicker } from "@/components/day-picker";
import { EarningsChart, type DayPoint } from "@/components/earnings-chart";
import { PageHeader, StatCard, tl } from "@/components/ui";

export const metadata = { title: "Kazanç" };
const RANGES = [7, 14, 30] as const;

export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ gun?: string; aralik?: string }> }) {
  const user = await requireOwner();
  const sp = await searchParams;
  const tz = user.timezone;
  const today = todayIn(tz);
  const day = sp.gun && isValidDay(sp.gun) && sp.gun <= today ? sp.gun : today;
  const range = (RANGES as readonly number[]).includes(Number(sp.aralik)) ? Number(sp.aralik) : 14;
  const rangeStart = addDays(day, -(range - 1));
  const monthStart = day.slice(0, 8) + "01";
  const lastWeek = addDays(day, -7);
  const qs = (p: Record<string, string | number>) => {
    const u = new URLSearchParams({ gun: day, aralik: String(range), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });
    return `/panel/kazanc?${u}`;
  };

  const r = await withTenant(user.tenantId, async (tx) => {
    const localDate = sql<string>`to_char(${appointments.startsAt} at time zone ${tz}, 'YYYY-MM-DD')`;
    const dayRange = (d: string) => and(gte(appointments.startsAt, zonedToUtc(d, 0, tz)), lt(appointments.startsAt, zonedToUtc(addDays(d, 1), 0, tz)));

    // Secilen gunun tum randevulari (hizmet/berber/kaynak kirilimi icin)
    const dayRows = await tx
      .select({
        status: appointments.status, price: appointments.priceCents, source: appointments.source,
        serviceName: services.name, staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .where(dayRange(day));

    // Aralik icindeki gunluk tamamlanan kazanc
    const series = await tx
      .select({ d: localDate, amount: sql<number>`sum(${appointments.priceCents})`.mapWith(Number), count: sql<number>`count(*)`.mapWith(Number) })
      .from(appointments)
      .where(and(
        eq(appointments.status, "completed"),
        gte(appointments.startsAt, zonedToUtc(rangeStart, 0, tz)),
        lt(appointments.startsAt, zonedToUtc(addDays(day, 1), 0, tz)),
      ))
      // Saat dilimi parametresi SELECT ve GROUP BY'da ayri baglandigi icin sutun sirasiyla grupla
      .groupBy(sql`1`);

    const sumCompleted = async (from: string, until: string | Date) =>
      (await tx
        .select({ s: sql<number>`coalesce(sum(${appointments.priceCents}), 0)`.mapWith(Number) })
        .from(appointments)
        .where(and(
          eq(appointments.status, "completed"),
          gte(appointments.startsAt, zonedToUtc(from, 0, tz)),
          lt(appointments.startsAt, typeof until === "string" ? zonedToUtc(until, 0, tz) : until),
        )))[0]?.s ?? 0;

    // Ay basindan secilen gune kadar berber bazinda rapor. Berber payi her randevuda hizmete ozel pay,
    // yoksa berberin varsayilan payi ile hesaplanir (staff_service_shares / staff.commission_pct).
    const from = zonedToUtc(monthStart, 0, tz), until = zonedToUtc(addDays(day, 1), 0, tz);
    const monthStaff = (await tx.execute<{ name: string; pct: number | null; done: number; revenue: number; no_show: number; share: number | null; mixed: boolean }>(sql`
      select s.name, s.commission_pct as pct,
        count(a.id) filter (where a.status = 'completed')::int as done,
        coalesce(sum(a.price_cents) filter (where a.status = 'completed'), 0)::int as revenue,
        count(a.id) filter (where a.status = 'no_show')::int as no_show,
        sum(round(a.price_cents * coalesce(x.pct, s.commission_pct) / 100.0))
          filter (where a.status = 'completed' and coalesce(x.pct, s.commission_pct) is not null)::int as share,
        coalesce(bool_or(x.pct is not null), false) as mixed
      from staff s
      left join appointments a on a.staff_id = s.id and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${until.toISOString()}::timestamptz
      left join staff_service_shares x on x.staff_id = s.id and x.service_id = a.service_id
      group by s.id, s.name, s.commission_pct`)).map((m) => ({ name: m.name, pct: m.pct, done: m.done, revenue: m.revenue, noShow: m.no_show, share: m.share, mixed: m.mixed }));

    return {
      monthStaff: monthStaff.filter((m) => m.done > 0 || m.noShow > 0),
      dayRows,
      series,
      // Bugun icin gecen haftanin AYNI SAATINE kadar olan kazancla karsilastir (gun bitmeden "%100 dusus" gostermesin)
      lastWeekAmount: await sumCompleted(lastWeek, day === today ? new Date(Date.now() - 7 * 86_400_000) : addDays(lastWeek, 1)),
      monthAmount: await sumCompleted(monthStart, addDays(day, 1)),
    };
  });

  // ---- Hesaplamalar ----
  const completed = r.dayRows.filter((x) => x.status === "completed");
  const booked = r.dayRows.filter((x) => x.status === "booked");
  const earned = completed.reduce((a, x) => a + x.price, 0);
  const expected = booked.reduce((a, x) => a + x.price, 0);
  const noShow = r.dayRows.filter((x) => x.status === "no_show");
  const cancelled = r.dayRows.filter((x) => x.status === "cancelled").length;
  const voiceCount = r.dayRows.filter((x) => x.source === "voice" && x.status !== "cancelled").length;
  const activeCount = r.dayRows.filter((x) => x.status !== "cancelled").length;
  const delta = r.lastWeekAmount > 0 ? ((earned - r.lastWeekAmount) / r.lastWeekAmount) * 100 : null;

  const byDay = new Map(r.series.map((s) => [s.d, s]));
  const points: DayPoint[] = Array.from({ length: range }, (_, i) => {
    const d = addDays(rangeStart, i);
    const s = byDay.get(d);
    return { day: d, amount: s?.amount ?? 0, count: s?.count ?? 0 };
  });
  const rangeTotal = points.reduce((a, p) => a + p.amount, 0);
  const workedDays = points.filter((p) => p.amount > 0).length;
  const best = points.reduce((b, p) => (p.amount > b.amount ? p : b), points[0]!);

  const group = (key: "serviceName" | "staffName") => {
    const m = new Map<string, { amount: number; count: number }>();
    for (const x of completed) {
      const e = m.get(x[key]) ?? { amount: 0, count: 0 };
      e.amount += x.price;
      e.count++;
      m.set(x[key], e);
    }
    return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount);
  };
  const byService = group("serviceName");
  const byStaff = group("staffName");

  return (
    <div>
      <PageHeader
        title="Kazanç"
        description="Tamamlanan randevulara göre hesaplanır. Ödemeler salonda nakit alınır."
        actions={
          <div className="flex items-center rounded-xl border border-line-strong bg-surface">
            <Link className="icon-btn size-9" href={qs({ gun: addDays(day, -1) })} aria-label="Önceki gün"><ChevronLeft className="size-4" /></Link>
            <DayPicker day={day} base="/panel/kazanc" />
            {day < today ? (
              <Link className="icon-btn size-9" href={qs({ gun: addDays(day, 1) })} aria-label="Sonraki gün"><ChevronRight className="size-4" /></Link>
            ) : (
              <span className="icon-btn size-9 opacity-30" aria-hidden><ChevronRight className="size-4" /></span>
            )}
          </div>
        }
      />

      {/* ---- Ana kart: gunluk kazanc ---- */}
      <section className="card mb-4 overflow-hidden">
        <div className="grid gap-px bg-line sm:grid-cols-[1.4fr_1fr]">
          <div className="bg-surface p-5 sm:p-6">
            <p className="text-[13px] font-medium text-fg-3">
              {day === today ? "Bugünkü kazanç" : <span className="capitalize">{formatDayLong(day, tz)}</span>}
            </p>
            <p className="tabular mt-1.5 text-4xl font-semibold tracking-tight sm:text-5xl">{tl(earned)}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              {delta !== null ? (
                <span className={clsx("inline-flex items-center gap-1 font-medium", delta >= 0 ? "text-ok" : "text-bad")}>
                  {delta >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                  %{Math.abs(delta).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}
                </span>
              ) : null}
              <span className="text-fg-3">
                {day === today ? "Geçen hafta bu saate kadar" : "Geçen hafta aynı gün"}: <span className="tabular font-medium text-fg-2">{tl(r.lastWeekAmount)}</span>
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-px bg-line">
            <Mini label="Beklenen" value={tl(expected)} sub={`${booked.length} randevu bekliyor`} />
            <Mini label="Gün sonu tahmini" value={tl(earned + expected)} sub="tamamı gelirse" />
            <Mini label="Bu ay" value={tl(r.monthAmount)} sub={`1–${Number(day.slice(8))} ${new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"))}`} />
            <Mini label="Ortalama fiş" value={completed.length ? tl(Math.round(earned / completed.length)) : "—"} sub="randevu başına" />
          </div>
        </div>
      </section>

      {/* ---- Gun istatistikleri ---- */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tamamlanan" value={completed.length} sub={`${activeCount} aktif randevudan`} icon={CalendarCheck2} tone="ok" />
        <StatCard label="Bekleyen" value={booked.length} sub={expected ? `${tl(expected)} değerinde` : "—"} icon={Hourglass} tone="brand" />
        <StatCard label="Gelmeyen" value={noShow.length} sub={noShow.length ? `${tl(noShow.reduce((a, x) => a + x.price, 0))} kayıp` : `${cancelled} iptal`} icon={UserX} tone="warn" />
        <StatCard label="Telefon asistanı" value={voiceCount} sub="AI ile alınan randevu" icon={PhoneCall} tone="ai" />
      </div>

      {/* ---- Gunluk kazanc grafigi ---- */}
      <section className="card mb-4 p-4 sm:p-5">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">Günlük kazanç</h2>
            <p className="mt-0.5 text-[13px] text-fg-3">
              Son {range} gün: <span className="tabular font-medium text-fg-2">{tl(rangeTotal)}</span>
              {workedDays > 0 && <> · günlük ort. <span className="tabular font-medium text-fg-2">{tl(Math.round(rangeTotal / workedDays))}</span></>}
              {best.amount > 0 && <> · en iyi gün {new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(best.day + "T12:00:00Z"))}</>}
            </p>
          </div>
          <div className="flex rounded-xl bg-surface-2 p-1" role="tablist" aria-label="Zaman aralığı">
            {RANGES.map((n) => (
              <Link
                key={n}
                href={qs({ aralik: n })}
                scroll={false}
                role="tab"
                aria-selected={n === range}
                className={clsx("rounded-lg px-3 py-1 text-[13px] font-medium transition", n === range ? "bg-surface text-fg shadow-card" : "text-fg-3 hover:text-fg")}
              >
                {n} gün
              </Link>
            ))}
          </div>
        </div>
        <EarningsChart data={points} selected={day} base="/panel/kazanc" />
      </section>

      {/* ---- Aylik berber raporu ve prim ---- */}
      <StaffReport rows={r.monthStaff} period={`1–${Number(day.slice(8))} ${new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"))}`} />

      {/* ---- Kirilimlar ---- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Breakdown title="Hizmetlere göre" subtitle="Seçilen gün, tamamlanan" rows={byService} total={earned} />
        <Breakdown title="Berberlere göre" subtitle="Seçilen gün, tamamlanan" rows={byStaff} total={earned} />
      </div>
    </div>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="bg-surface px-4 py-3.5">
      <p className="text-xs font-medium text-fg-3">{label}</p>
      <p className="tabular mt-1 truncate text-lg font-semibold tracking-tight">{value}</p>
      <p className="truncate text-[11px] text-fg-3">{sub}</p>
    </div>
  );
}

function Breakdown({ title, subtitle, rows, total }: { title: string; subtitle: string; rows: { name: string; amount: number; count: number }[]; total: number }) {
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-0.5 mb-4 text-[13px] text-fg-3">{subtitle}</p>
      {rows.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-5 text-sm text-fg-3">
          <Wallet className="size-4" /> Bu gün henüz tamamlanan randevu yok.
        </div>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{r.name} <span className="font-normal text-fg-3">· {r.count}</span></span>
                <span className="tabular shrink-0 font-semibold">
                  {tl(r.amount)} <span className="ml-1 text-xs font-normal text-fg-3">%{total ? Math.round((r.amount / total) * 100) : 0}</span>
                </span>
              </div>
              <div className="h-2 rounded-full bg-surface-2">
                <div className="h-2 rounded-full bg-brand" style={{ width: `${Math.max((r.amount / max) * 100, 2)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StaffReport({ rows, period }: { rows: { name: string; pct: number | null; done: number; revenue: number; noShow: number; share: number | null; mixed: boolean }[]; period: string }) {
  const sorted = [...rows].sort((a, b) => b.revenue - a.revenue);
  const total = { done: 0, revenue: 0, noShow: 0, share: 0, salon: 0 };
  for (const r of sorted) {
    total.done += r.done; total.revenue += r.revenue; total.noShow += r.noShow;
    total.share += r.share ?? 0; total.salon += r.revenue - (r.share ?? 0);
  }
  const anyShare = sorted.some((r) => r.share !== null);
  const rate = (r: (typeof rows)[number]) => (r.mixed ? "hizmete göre" : r.pct != null ? `%${r.pct}` : "");
  return (
    <section className="card mb-4 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <div>
          <h2 className="text-[15px] font-semibold">Berber raporu</h2>
          <p className="mt-0.5 text-[13px] text-fg-3">{period} · tamamlanan randevular</p>
        </div>
        <Link href="/panel/yonetim#berberler" className="text-[13px] font-medium text-brand hover:underline">Kazanç payları</Link>
      </div>
      {sorted.length === 0 ? (
        <div className="m-4 flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-5 text-sm text-fg-3 sm:m-5">
          <Wallet className="size-4" /> Bu ay henüz tamamlanan randevu yok.
        </div>
      ) : (
        <>
          {/* Telefonda liste */}
          <ul className="mt-3 divide-y divide-line border-t border-line sm:hidden">
            {sorted.map((r) => (
              <li key={r.name} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{r.name}</span>
                  <span className="tabular shrink-0 font-semibold">{tl(r.revenue)}</span>
                </div>
                <p className="tabular mt-0.5 text-[13px] text-fg-3">
                  {r.done} randevu · <span className={r.noShow ? "text-warn" : ""}>{r.noShow} gelmedi</span>
                </p>
                {r.share !== null && (
                  <p className="tabular mt-0.5 text-[13px] text-fg-3">
                    Berber payı <span className="font-medium text-fg-2">{tl(r.share)}</span> ({rate(r)}) · salona {tl(r.revenue - r.share)}
                  </p>
                )}
              </li>
            ))}
            {sorted.length > 1 && (
              <li className="bg-surface-2/60 px-4 py-3">
                <div className="flex items-baseline justify-between font-semibold"><span>Toplam</span><span className="tabular">{tl(total.revenue)}</span></div>
                {anyShare && <p className="tabular mt-0.5 text-[13px] text-fg-3">Berberlere {tl(total.share)} · salona {tl(total.salon)}</p>}
              </li>
            )}
          </ul>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-y border-line text-left text-xs text-fg-3">
                  <th className="px-4 py-2 font-medium sm:px-5">Berber</th>
                  <th className="px-3 py-2 text-right font-medium">Tamamlanan</th>
                  <th className="px-3 py-2 text-right font-medium">Gelmeyen</th>
                  <th className="px-3 py-2 text-right font-medium">Gelir</th>
                  <th className="px-3 py-2 text-right font-medium">Berber payı</th>
                  <th className="px-4 py-2 text-right font-medium sm:px-5">Salona kalan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sorted.map((r) => (
                  <tr key={r.name}>
                    <td className="px-4 py-3 font-medium sm:px-5">{r.name}</td>
                    <td className="tabular px-3 py-3 text-right">{r.done}</td>
                    <td className={clsx("tabular px-3 py-3 text-right", r.noShow ? "text-warn" : "text-fg-3")}>{r.noShow}</td>
                    <td className="tabular px-3 py-3 text-right font-semibold">{tl(r.revenue)}</td>
                    <td className="tabular px-3 py-3 text-right">
                      {r.share === null ? <span className="text-fg-3">—</span> : <>{tl(r.share)} <span className="text-xs text-fg-3">{rate(r)}</span></>}
                    </td>
                    <td className="tabular px-4 py-3 text-right sm:px-5">{r.share === null ? <span className="text-fg-3">—</span> : tl(r.revenue - r.share)}</td>
                  </tr>
                ))}
              </tbody>
              {sorted.length > 1 && (
                <tfoot>
                  <tr className="border-t border-line-strong bg-surface-2/60 font-semibold">
                    <td className="px-4 py-3 sm:px-5">Toplam</td>
                    <td className="tabular px-3 py-3 text-right">{total.done}</td>
                    <td className="tabular px-3 py-3 text-right">{total.noShow}</td>
                    <td className="tabular px-3 py-3 text-right">{tl(total.revenue)}</td>
                    <td className="tabular px-3 py-3 text-right">{anyShare ? tl(total.share) : "—"}</td>
                    <td className="tabular px-4 py-3 text-right sm:px-5">{anyShare ? tl(total.salon) : "—"}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </>
      )}
    </section>
  );
}
