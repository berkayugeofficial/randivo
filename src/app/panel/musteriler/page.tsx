import Link from "next/link";
import { and, desc, eq, ilike, notLike, or, sql } from "drizzle-orm";
import { Search, Upload, UserPlus, Users } from "lucide-react";
import { CallButton, WhatsAppButton } from "@/components/contact-buttons";
import { greetingMessage } from "@/lib/whatsapp";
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
      .where(and(
        notLike(customers.phone, "+99%"), // KVKK ile anonimlestirilmis kayitlar listelenmez
        q ? or(ilike(customers.name, pattern), digits.length >= 3 ? ilike(customers.phone, `%${digits}%`) : undefined) : undefined,
      ))
      .groupBy(customers.id)
      .orderBy(sql`max(${appointments.startsAt}) desc nulls last`, desc(customers.createdAt))
      .limit(100),
    total: (await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(customers).where(notLike(customers.phone, "+99%")))[0]?.n ?? 0,
  }));

  const fmtDate = (d: Date) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: user.timezone }).format(d);

  return (
    <div>
      <PageHeader
        title="Müşteriler"
        description={`${total.toLocaleString("tr-TR")} kayıtlı müşteri`}
        actions={
          <>
            {owner && <Link href="/panel/musteriler/ice-aktar" className="btn btn-secondary btn-sm"><Upload className="size-4" />İçe aktar</Link>}
            <Link href="/panel/musteriler/yeni" className="btn btn-primary btn-sm"><UserPlus className="size-4" />Yeni müşteri</Link>
          </>
        }
      />
      <form role="search" className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-3" />
        <input name="q" defaultValue={q} className="input pl-10" placeholder="İsim veya telefon ile ara" maxLength={60} aria-label="Müşteri ara" />
      </form>

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={q ? "Sonuç bulunamadı" : "Henüz müşteri yok"}
            description={q ? "Farklı bir isim veya numara deneyin." : "Rehberinizi veya Excel listenizi içe aktarabilir ya da ilk randevuyla otomatik oluşmasını bekleyebilirsiniz."}
            action={!q && owner ? <Link href="/panel/musteriler/ice-aktar" className="btn btn-primary btn-sm"><Upload className="size-4" />Listeyi içe aktar</Link> : undefined}
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
                <Avatar name={c.name} size={40} />
                <Link href={`/panel/musteriler/${c.id}`} className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{c.name}</p>
                    {c.noShow > 0 && <Badge tone="warn">{c.noShow} kez gelmedi</Badge>}
                  </div>
                  <p className="tabular truncate text-[13px] text-fg-3">
                    {c.visits} ziyaret
                    {owner && c.spent > 0 && <> · {tl(c.spent)}</>}
                    {c.last && <> · son {fmtDate(c.last)}</>}
                  </p>
                </Link>
                <div className="flex shrink-0 gap-1.5">
                  <WhatsAppButton phone={c.phone} iconOnly text={greetingMessage({ name: c.name, salon: user.tenantName })} />
                  <CallButton phone={c.phone} iconOnly />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
