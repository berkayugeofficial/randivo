/** Abonelik tarih hesaplari (saf; panel, yonetici paneli ve testlerde kullanilir) */
/** Abonelik durumu: null (takip yok), ok, soon (7 gun icinde bitiyor), overdue (gecikti) */
export function billingState(paidUntil: string | null, today: string): { state: "none" | "ok" | "soon" | "overdue"; days: number } {
  if (!paidUntil) return { state: "none", days: 0 };
  const diff = Math.round((Date.parse(paidUntil) - Date.parse(today)) / 86_400_000);
  return { state: diff < 0 ? "overdue" : diff <= 7 ? "soon" : "ok", days: Math.abs(diff) };
}

/** YYYY-MM-DD'ye ay ekler (ay sonu tasmasinda ayin son gunu) */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

export const fmtDay = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day + "T00:00:00Z"));
