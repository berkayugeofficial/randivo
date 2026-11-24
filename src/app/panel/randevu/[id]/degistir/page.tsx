import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, customers, services, staff } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDayLong, formatTime, localDay, todayIn } from "@/lib/time";
import { PageHeader } from "@/components/ui";
import { RescheduleForm } from "./form";

export const metadata = { title: "Saati değiştir" };

export default async function ReschedulePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const tz = user.timezone;
  const data = await withTenant(user.tenantId, async (tx) => {
    const [a] = await tx
      .select({
        id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, staffId: appointments.staffId,
        serviceId: appointments.serviceId, serviceName: services.name, customerName: customers.name,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(eq(appointments.id, id));
    const staffRows = await tx.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt));
    return { a, staffRows };
  });
  const a = data.a;
  if (!a) notFound();
  const day = localDay(a.startsAt, tz);
  const current = `${formatDayLong(day, tz)} · ${formatTime(a.startsAt, tz)}`;
  const today = todayIn(tz);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Saati değiştir" description={`${a.customerName} · ${a.serviceName}`} />
      {a.status !== "booked" ? (
        <div className="card p-5 text-sm text-fg-2">
          Bu randevu artık bekleyen bir randevu değil, saati değiştirilemez.{" "}
          <Link className="font-medium text-brand" href={`/panel?gun=${day}`}>Takvime dön</Link>
        </div>
      ) : (
        <RescheduleForm
          id={a.id} serviceId={a.serviceId} staff={data.staffRows} currentStaffId={a.staffId}
          initialDay={day < today ? today : day} today={today} current={current}
        />
      )}
    </div>
  );
}
