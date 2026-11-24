import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Scissors } from "lucide-react";
import { withTenant } from "@/db/client";
import { services, staff } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isValidDay, todayIn } from "@/lib/time";
import { EmptyState, PageHeader } from "@/components/ui";
import { NewAppointmentForm } from "./form";

export const metadata = { title: "Yeni randevu" };

export default async function NewAppointmentPage({ searchParams }: { searchParams: Promise<{ gun?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayIn(user.timezone);
  const day = sp.gun && isValidDay(sp.gun) && sp.gun >= today ? sp.gun : today;
  const data = await withTenant(user.tenantId, async (tx) => ({
    services: await tx
      .select({ id: services.id, name: services.name, durationMin: services.durationMin, priceCents: services.priceCents })
      .from(services).where(eq(services.active, true)).orderBy(asc(services.name)),
    staff: await tx.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt)),
  }));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Yeni randevu" description="Hizmeti ve saati seçin, müşteri bilgilerini girin." />
      {data.services.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Scissors}
            title="Henüz hizmet eklenmemiş"
            description="Randevu oluşturabilmek için önce en az bir hizmet tanımlayın."
            action={user.role === "owner" ? <Link className="btn btn-primary btn-sm" href="/panel/yonetim#hizmetler">Hizmet ekle</Link> : undefined}
          />
        </div>
      ) : (
        <NewAppointmentForm services={data.services} staff={data.staff} initialDay={day} today={today} />
      )}
    </div>
  );
}
