"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export function useIsActive(href: string) {
  const path = usePathname();
  return href === "/panel" ? path === "/panel" : path === href || path.startsWith(href + "/");
}

/** Yan menu ogesi (masaustu) */
export function SideLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  const active = useIsActive(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition",
        active ? "bg-surface text-fg shadow-card ring-1 ring-line" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
      )}
    >
      <span className={clsx("[&>svg]:size-[18px]", active ? "text-brand" : "text-fg-3")}>{icon}</span>
      {children}
    </Link>
  );
}

/** Alt menu ogesi (mobil) */
export function TabLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  const active = useIsActive(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-medium transition",
        active ? "text-fg" : "text-fg-3",
      )}
    >
      <span className={clsx("relative [&>svg]:size-[22px]", active && "text-brand")}>{icon}</span>
      {children}
    </Link>
  );
}
