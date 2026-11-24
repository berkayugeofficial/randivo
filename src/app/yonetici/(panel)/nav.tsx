"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export function AdminNav({ items }: { items: { href: string; label: string; badge?: number; tone?: "bad" | "warn" }[] }) {
  const path = usePathname();
  return (
    <nav className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {items.map((i) => {
        const active = i.href === "/yonetici" ? path === i.href : path === i.href || path.startsWith(i.href + "/");
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition",
              active ? "bg-white/12 text-white" : "text-white/65 hover:bg-white/6 hover:text-white",
            )}
          >
            {i.label}
            {!!i.badge && (
              <span className={clsx("tabular rounded-full px-1.5 text-[11px] font-semibold leading-5", i.tone === "bad" ? "bg-[#f07a72] text-[#2a0c0a]" : "bg-[#e9a83a] text-[#2a1a00]")}>
                {i.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
