// Telefon asistaninin randevu verebilecegi tarih araligi (saf fonksiyonlar; kolay test edilir).
import { addDays } from "./time";

/** Telefonla en fazla kac gun ileriye randevu verilir (bugun + 7 gun: gelecek haftanin ayni gunu dahil) */
export const MAX_VOICE_DAYS = 7;

/** Telefonla randevu verilebilecek son gun (YYYY-MM-DD) */
export const voiceLastDay = (today: string) => addDays(today, MAX_VOICE_DAYS);

/** Gun uygunsa null, degilse asistanin musteriye aktaracagi aciklama */
export function voiceDayError(day: string, today: string): string | null {
  if (day < today) return "Gecmis bir tarihe randevu verilemez.";
  if (day > voiceLastDay(today)) {
    return `Telefonla en fazla 1 hafta sonrasina (${voiceLastDay(today)} tarihine kadar) randevu verilebilir. Musteriye daha yakin bir gun onerin.`;
  }
  return null;
}

/** Istenen gun doluysa en yakin bos gun icin bakilacak gunler: istenen gunden son gune kadar */
export function voiceSearchDays(day: string, today: string): string[] {
  const last = voiceLastDay(today);
  const out: string[] = [];
  for (let d = day; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}
