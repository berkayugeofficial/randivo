"use client";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";

/** Tarih secici: dokununca yerel takvim acilir, secilen gune gider. */
export function DayPicker({ day, base = "/panel" }: { day: string; base?: string }) {
  const router = useRouter();
  const label = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
  return (
    <label className="relative flex h-9 cursor-pointer items-center gap-1.5 px-2 text-[13px] font-medium">
      <CalendarDays className="size-4 text-fg-3" />
      <span className="tabular">{label}</span>
      <input
        type="date"
        value={day}
        aria-label="Tarih seç"
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => e.target.value && router.push(`${base}?gun=${e.target.value}`)}
        onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
      />
    </label>
  );
}
