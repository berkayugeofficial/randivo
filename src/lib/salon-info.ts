// Musteriye gosterilen salon bilgileri: yol tarifi baglantisi ve calisma saatleri (saf fonksiyonlar).

/** Salonun harita baglantisi; ozel baglanti yoksa adresten Google Haritalar aramasi. Ikisi de yoksa null. */
export function directionsUrl(address: string | null | undefined, mapsUrl: string | null | undefined): string | null {
  if (mapsUrl && /^https:\/\//.test(mapsUrl)) return mapsUrl;
  if (address?.trim()) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
  return null;
}

const DAY_SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // pazartesiden baslar
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Berberlerin calisma saatlerinden salonun acik oldugu saatler; ayni saatlerdeki ardisik gunler birlestirilir.
 * Ornek: [{ days: "Pzt–Cmt", hours: "09:00–20:00" }, { days: "Paz", hours: null }]  (null = kapali)
 */
export function openingHours(rows: { weekday: number; startMin: number; endMin: number }[]): { days: string; hours: string | null }[] {
  const perDay = ORDER.map((wd) => {
    const r = rows.filter((x) => x.weekday === wd && x.endMin > x.startMin);
    return r.length ? `${hhmm(Math.min(...r.map((x) => x.startMin)))}–${hhmm(Math.max(...r.map((x) => x.endMin)))}` : null;
  });
  const out: { days: string; hours: string | null }[] = [];
  let i = 0;
  while (i < ORDER.length) {
    let j = i;
    while (j + 1 < ORDER.length && perDay[j + 1] === perDay[i]) j++;
    const first = DAY_SHORT[ORDER[i]!]!;
    const last = DAY_SHORT[ORDER[j]!]!;
    out.push({ days: i === j ? first : `${first}–${last}`, hours: perDay[i]! });
    i = j + 1;
  }
  return out;
}
