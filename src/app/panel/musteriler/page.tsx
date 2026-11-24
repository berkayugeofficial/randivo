import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { Phone, Search, Users } from "lucide-react";
import { withTenant } from "@/db/client";
import { appointments, customers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Avatar, Badge, EmptyState, PageHeader, tl } from "@/components/ui";

export const metadata = { title: "Müşteriler" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const owner = user.role === "owner";
  const q = ((await searchParams).q ?? "").trim().slice(0, 60);
  // LIKE ozel karakterlerini kacir (kullanici girdisi kalip olarak yorumlanmasin)
  const pattern = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const digits = q.replace(/\D/g, "").replace(/^0/, "");

  const { rows, total } = await withTenant(user.tenantId, async (tx) => ({
    rows: await tx
      .select({
        id: customers.id, name: customers.name, phone: customers.phone,
        visits: sql<number>`count(${appointments.id}) filter (where ${appointments.status} = 'completed')`.mapWith(Number),
        noShow: sql<number>`count(${appointments.id}) filter (where ${appointments.status} = 'no_show')`.mapWith(Number),
        spent: sql<number>`coalesce(sum(${appointments.priceCents}) filter (where ${appointments.status} = 'completed'), 0)`.mapWith(Number),
        last: sql<Date | null>`max(${appointments.startsAt}) filter (where ${appointments.status} <> 'cancelled')`.mapWith((v) => (v ? new Date(v) : null)),
      })
      .from(customers)
      .leftJoin(appointments, eq(appointments.customerId, customers.id))
      .where(q ? or(ilike(customers.name, pattern), digits.length >= 3 ? ilike(customers.phone, `%${digits}%`) : undefined) : undefined)
      .groupBy(customers.id)
      .orderBy(sql`max(${appointments.startsAt}) desc nulls last`, desc(customers.createdAt))
      .limit(100),
    total: (await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(customers))[0]?.n ?? 0,
  }));

  const fmtDate = (d: Date) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: user.timezone }).format(d);

  return (
    <div>
      <PageHeader title="Müşteriler" description={`${total} kayıtlı müşteri`} />
      <form role="search" className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-3" />
        <input name="q" defaultValue={q} className="input pl-10" placeholder="İsim veya telefon ile ara" maxLength={60} aria-label="Müşteri ara" />
      </form>

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={q ? "Sonuç bulunamadı" : "Henüz müşteri yok"}
            description={q ? "Farklı bir isim veya numara deneyin." : "İlk randevuyla birlikte müşteri kaydı otomatik oluşur."}
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={c.name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{c.name}</p>
                    {c.noShow > 0 && <Badge tone="warn">{c.noShow} kez gelmedi</Badge>}
                  </div>
                  <p className="tabular truncate text-[13px] text-fg-3">
                    {c.visits} ziyaret
                    {owner && c.spent > 0 && <> · {tl(c.spent)}</>}
                    {c.last && <> · son {fmtDate(c.last)}</>}
                  </p>
                </div>
                <a href={`tel:${c.phone}`} className="icon-btn border border-line" aria-label={`${c.name} ara`} title={c.phone}>
                  <Phone className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
