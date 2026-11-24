import Link from "next/link";
import { sql } from "drizzle-orm";
import { LogOut, ShieldCheck } from "lucide-react";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-auth";
import { adminLogoutAction } from "../actions";
import { AdminNav } from "./nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const [o] = await db.execute<{ tenants_pending: number; logs_critical: number; logs_error: number }>(sql`select * from platform_overview()`);
  const problems = (o?.logs_critical ?? 0) + (o?.logs_error ?? 0);

  return (
    <div className="min-h-dvh">
      <header className="bg-[#0e0f12] text-white">
        <div className="mx-auto max-w-3xl px-4 pt-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <Link href="/yonetici" className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-white text-[#0e0f12]"><ShieldCheck className="size-4" /></span>
              <span className="truncate text-[15px] font-semibold">Yazılım Yönetimi</span>
            </Link>
            <div className="flex items-center gap-2">
              <span className="hidden text-sm text-white/60 sm:block">{admin.name}</span>
              <form action={adminLogoutAction}>
                <button type="submit" className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-white/70 transition hover:bg-white/8 hover:text-white">
                  <LogOut className="size-4" /><span className="hidden sm:inline">Çıkış</span>
                </button>
              </form>
            </div>
          </div>
          <div className="mt-3 pb-3">
            <AdminNav
              items={[
                { href: "/yonetici", label: "Genel bakış" },
                { href: "/yonetici/salonlar", label: "Salonlar", badge: o?.tenants_pending, tone: "warn" },
                { href: "/yonetici/davetler", label: "Davetler" },
                { href: "/yonetici/hatalar", label: "Hatalar", badge: problems, tone: (o?.logs_critical ?? 0) > 0 ? "bad" : "warn" },
                { href: "/yonetici/guvenlik", label: "Güvenlik" },
              ]}
            />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
    </div>
  );
}
