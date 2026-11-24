import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { fmtDateTime } from "@/lib/platform";
import { ActionForm } from "@/components/action-form";
import { InviteForm } from "./invite-form";
import { revokeInviteAction } from "../../actions";
import { Pill } from "../parts";

export const metadata = { title: "Davetler" };

type Row = {
  id: string; note: string | null; created_at: string | Date; expires_at: string | Date; used_at: string | Date | null;
  revoked_at: string | Date | null; tenant_name: string | null;
};

export default async function AdminInvites() {
  const rows = await db.execute<Row>(sql`select * from platform_invites_list(100)`);
  const now = Date.now();
  // Sadece ise yarayanlar: bekleyen davetler ve son kullanilanlar (iptal/suresi dolmuslar gosterilmez)
  const open = rows.filter((r) => !r.used_at && !r.revoked_at && new Date(r.expires_at).getTime() > now);
  const used = rows.filter((r) => r.used_at).slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Davetler</h1>
        <p className="mt-0.5 text-sm text-fg-3">Yeni salon sadece buradan oluşturduğunuz tek kullanımlık linkle açılır. Siz onaylayana kadar salon kullanılamaz.</p>
      </div>

      <section className="card p-4 sm:p-5">
        <InviteForm />
      </section>

      {open.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">Bekleyen davetler</h2>
          <ul className="divide-y divide-line">
            {open.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.note || "Not yok"}</p>
                  <p className="text-[13px] text-fg-3">Son gün {fmtDateTime(new Date(r.expires_at))}</p>
                </div>
                <ActionForm action={revokeInviteAction} confirm="Bu davet linki iptal edilsin mi? Link artık çalışmaz.">
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="btn btn-ghost btn-sm">İptal et</button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      {used.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">Kullanılan davetler</h2>
          <ul className="divide-y divide-line">
            {used.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.tenant_name ?? r.note ?? "Salon silinmiş"}</p>
                  <p className="text-[13px] text-fg-3">{fmtDateTime(new Date(r.used_at!))}</p>
                </div>
                <Pill tone="ok">Salon açıldı</Pill>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
