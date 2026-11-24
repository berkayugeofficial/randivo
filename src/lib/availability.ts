// Bos saat hesaplama (saf fonksiyon, veritabanindan bagimsiz -> kolay test edilir)
import { zonedToUtc } from "./time";

export type WorkInterval = { staffId: string; startMin: number; endMin: number };
export type Busy = { staffId: string | null; start: Date; end: Date };
export type Slot = { staffId: string; startsAt: Date; endsAt: Date };

/**
 * Online randevu penceresi: en az minNoticeMin dakika sonrasi, en fazla maxDays gun ilerisi (yerel gun olarak).
 * Gun "YYYY-MM-DD"; bugun = 0. gun.
 */
export function inOnlineWindow(p: { startsAt: Date; now: Date; minNoticeMin: number; maxDays: number; day: string; today: string }): boolean {
  if (p.startsAt.getTime() < p.now.getTime() + p.minNoticeMin * 60_000) return false;
  const dayDiff = Math.round((Date.parse(p.day + "T00:00:00Z") - Date.parse(p.today + "T00:00:00Z")) / 86_400_000);
  return dayDiff >= 0 && dayDiff < p.maxDays;
}

export function computeSlots(input: {
  day: string;
  tz: string;
  stepMin: number;
  durationMin: number;
  now: Date;
  staffIds: string[];
  hours: WorkInterval[];
  busy: Busy[];
}): Slot[] {
  const { day, tz, stepMin, durationMin, now, staffIds, hours, busy } = input;
  const out: Slot[] = [];
  for (const staffId of staffIds) {
    const blocks = busy.filter((b) => b.staffId === null || b.staffId === staffId);
    for (const h of hours.filter((x) => x.staffId === staffId)) {
      const first = Math.ceil(h.startMin / stepMin) * stepMin;
      for (let t = first; t + durationMin <= h.endMin; t += stepMin) {
        const startsAt = zonedToUtc(day, t, tz);
        const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
        if (startsAt <= now) continue;
        if (blocks.some((b) => b.start < endsAt && b.end > startsAt)) continue;
        out.push({ staffId, startsAt, endsAt });
      }
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.staffId.localeCompare(b.staffId));
}
