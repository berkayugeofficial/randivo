import Link from "next/link";
import { BellRing, CalendarDays, ChartColumnBig, CircleUserRound, CreditCard, Hourglass, LogOut, MailWarning, PauseCircle, Plus, Scissors, Settings, Users } from "lucide-react";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { requireUser, type SessionUser } from "@/lib/auth";
import { salonImages } from "@/lib/salon-images";
import { billingState, fmtDay } from "@/lib/billing";
import { todayIn } from "@/lib/time";
import { logoutAction } from "../auth-actions";
import { LiveRefresh } from "@/components/live-refresh";
import { PushToggle } from "@/components/push-toggle";
import { SideLink, TabLink } from "@/components/nav-link";
import { Avatar } from "@/components/ui";

/** Salon logosu; yoksa makas simgesi */
function SalonMark({ logo, className, icon }: { logo?: string; className: string; icon: string }) {
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" className={`${className} shrink-0 border border-line bg-white object-contain p-0.5`} />
  ) : (
    <span className={`${className} flex shrink-0 items-center justify-center bg-ink text-ink-fg`}><Scissors className={icon} /></span>
  );
}

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.tenantStatus !== "active") return <SalonLocked user={user} />;
  const owner = user.role === "owner";
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const [t] = await withTenant(user.tenantId, (tx) => tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, user.tenantId)));
  const logo = t ? (await salonImages(t.slug)).logo?.url : undefined;

  const nav = [
    { href: "/panel", label: "Takvim", icon: <CalendarDays /> },
    { href: "/panel/hatirlatmalar", label: "Hatırlat", icon: <BellRing /> },
    ...(owner ? [{ href: "/panel/kazanc", label: "Kazanç", icon: <ChartColumnBig /> }] : []),
    { href: "/panel/musteriler", label: "Müşteriler", icon: <Users /> },
    ...(owner ? [{ href: "/panel/yonetim", label: "Yönetim", icon: <Settings /> }] : []),
  ];
  // Mobil alt menude ortada "yeni randevu" dugmesi
  const mid = Math.ceil(nav.length / 2);

  return (
    <div className="min-h-dvh lg:pl-64">
      <LiveRefresh />

      {/* ---------- Masaustu yan menu ---------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-bg px-3 py-4 lg:flex">
        <Link href="/panel" className="mb-6 flex items-center gap-2.5 px-2">
          <SalonMark logo={logo} className="size-9 rounded-xl" icon="size-[18px]" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold">{user.tenantName}</span>
            <span className="block text-xs text-fg-3">Randevu paneli</span>
          </span>
        </Link>

        <Link href="/panel/randevu/yeni" className="btn btn-primary mb-5 w-full">
          <Plus className="size-4" /> Yeni randevu
        </Link>

        <nav className="flex flex-col gap-1">
          {nav.map((n) => <SideLink key={n.href} href={n.href} icon={n.icon}>{n.label}</SideLink>)}
        </nav>

        <div className="mt-auto space-y-1 border-t border-line pt-3">
          <PushToggle vapidKey={vapid} variant="row" />
          <div className="flex items-center gap-1 rounded-xl py-1">
            <Link href="/panel/hesap" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-surface-2" title="Hesabım">
              <Avatar name={user.name} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{user.name}</span>
                <span className="block truncate text-xs text-fg-3">{owner ? "Salon sahibi" : "Çalışan"} · Hesabım</span>
              </span>
            </Link>
            <form action={logoutAction}>
              <button className="icon-btn size-8" type="submit" title="Çıkış yap" aria-label="Çıkış yap">
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* ---------- Mobil ust cubuk ---------- */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-line bg-bg/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:hidden">
        <Link href="/panel" className="flex min-w-0 items-center gap-2.5">
          <SalonMark logo={logo} className="size-8 rounded-lg" icon="size-4" />
          <span className="truncate text-[15px] font-semibold">{user.tenantName}</span>
        </Link>
        <div className="flex items-center">
          <PushToggle vapidKey={vapid} />
          <Link href="/panel/hesap" className="icon-btn" title="Hesabım" aria-label="Hesabım">
            <CircleUserRound className="size-5" />
          </Link>
          <form action={logoutAction}>
            <button className="icon-btn" type="submit" title="Çıkış yap" aria-label="Çıkış yap">
              <LogOut className="size-5" />
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
        {!user.emailVerified && (
          <Link href="/panel/hesap" className="mb-4 flex items-center gap-2.5 rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-warn transition hover:opacity-90">
            <MailWarning className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <b className="font-semibold">E-postanızı doğrulayın.</b> Şifrenizi unutursanız hesabınıza geri dönebilmeniz için gerekli.
            </span>
            <span className="shrink-0 font-semibold underline-offset-4 hover:underline">Hesabım</span>
          </Link>
        )}
        {owner && <PaymentBanner paidUntil={user.tenantPaidUntil} timezone={user.timezone} />}
        {children}
      </main>

      {/* ---------- Mobil alt menu ---------- */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-stretch">
          {nav.slice(0, mid).map((n) => <TabLink key={n.href} href={n.href} icon={n.icon}>{n.label}</TabLink>)}
          <div className="flex flex-1 items-center justify-center">
            <Link
              href="/panel/randevu/yeni"
              aria-label="Yeni randevu"
              className="-mt-5 flex size-14 items-center justify-center rounded-2xl bg-ink text-ink-fg shadow-pop ring-4 ring-bg transition active:scale-95"
            >
              <Plus className="size-6" />
            </Link>
          </div>
          {nav.slice(mid).map((n) => <TabLink key={n.href} href={n.href} icon={n.icon}>{n.label}</TabLink>)}
        </div>
      </nav>
    </div>
  );
}

/** Onay bekleyen ya da askidaki salon: panel yerine bilgi ekrani (aksiyonlar sunucuda da engelli) */
function SalonLocked({ user }: { user: SessionUser }) {
  const pending = user.tenantStatus === "pending";
  return (
    <div className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="card w-full max-w-md p-6 text-center sm:p-8">
        <span className={`mx-auto flex size-12 items-center justify-center rounded-2xl ${pending ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad"}`}>
          {pending ? <Hourglass className="size-6" /> : <PauseCircle className="size-6" />}
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">
          {pending ? "Salonunuz onay bekliyor" : "Hesabınız geçici olarak durduruldu"}
        </h1>
        <p className="mt-2 text-[15px] text-fg-2">
          {pending
            ? `"${user.tenantName}" için kaydınız alındı. Onaylandığında ${user.email} adresine e-posta göndereceğiz; bu sayfayı yenileyerek de kontrol edebilirsiniz.`
            : `"${user.tenantName}" salonunun paneli, online randevu sayfası ve hatırlatmaları şu an kapalı.`}
        </p>
        {!pending && user.tenantStatusNote && (
          <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left text-[13px] text-fg-2">Not: {user.tenantStatusNote}</p>
        )}
        {!pending && <p className="mt-3 text-[13px] text-fg-3">Bilgi almak için bizimle iletişime geçin.</p>}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {pending && <Link href="/panel" className="btn btn-primary">Yenile</Link>}
          <form action={logoutAction}>
            <button type="submit" className="btn btn-secondary w-full"><LogOut className="size-4" />Çıkış yap</button>
          </form>
        </div>
      </div>
    </div>
  );
}

/** Sahibe abonelik hatirlatmasi: 7 gun kala ve gecikince (askiya alma yonetici kararidir) */
function PaymentBanner({ paidUntil, timezone }: { paidUntil: string | null; timezone: string }) {
  if (!paidUntil) return null;
  const { state, days } = billingState(paidUntil, todayIn(timezone));
  if (state !== "soon" && state !== "overdue") return null;
  const day = fmtDay(paidUntil);
  return (
    <div className={`mb-4 flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] ${state === "overdue" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>
      <CreditCard className="size-4 shrink-0" />
      <span>
        {state === "overdue"
          ? <><b className="font-semibold">Abonelik ödemeniz {days} gün gecikti</b> ({day}). Hizmetin durmaması için lütfen ödeme yapın.</>
          : <><b className="font-semibold">Abonelik ödemeniz {days === 0 ? "bugün" : `${days} gün sonra`} doluyor</b> ({day}).</>}
      </span>
    </div>
  );
}
