// Saat dilimi yardimcilari (harici kutuphane olmadan, Intl ile). Tarihler "YYYY-MM-DD" yerel gun olarak tasinir.

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parts(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year!, m: +p.month!, d: +p.day!, hh: +p.hour!, mm: +p.minute!, ss: +p.second! };
}

/** tz'nin verilen andaki UTC farki (ms) */
export function tzOffsetMs(tz: string, date: Date): number {
  const p = parts(date, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Yerel gun + gun icindeki dakika -> UTC an */
export function zonedToUtc(day: string, minutes: number, tz: string): Date {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let ts = guess - tzOffsetMs(tz, new Date(guess));
  // Yaz saati gecislerinde ikinci duzeltme
  ts = guess - tzOffsetMs(tz, new Date(ts));
  return new Date(ts);
}

export function localDay(date: Date, tz: string): string {
  const p = parts(date, tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function todayIn(tz: string): string {
  return localDay(new Date(), tz);
}

/** 0=Pazar ... 6=Cumartesi */
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function isValidDay(day: string): boolean {
  if (!DATE_RE.test(day)) return false;
  const t = new Date(day + "T00:00:00Z");
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === day;
}

export function formatTime(date: Date, tz: string): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

export function formatDayLong(day: string, tz = "UTC"): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" })
    .format(zonedToUtc(day, 12 * 60, tz));
}

export function minutesToHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function hhmmToMinutes(s: string): number | null {
  const m = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  const v = +m[1]! * 60 + +m[2]!;
  return v <= 1440 ? v : null;
}
