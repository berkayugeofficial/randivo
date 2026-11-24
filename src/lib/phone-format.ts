/**
 * Turkiye telefonunu gorunen bicime cevirir: "+905324931477" -> "(532) 493 14 77".
 * Hem sunucu hem istemci tarafinda kullanilir (PhoneInput ve listeler).
 */

/** Numaradan 10 haneyi cikarir: basindaki +90 / 90 / 0 atilir */
export function nationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("90") && d.length > 10) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

export function groupTrDigits(d: string): string {
  if (!d) return "";
  if (d.length <= 3) return `(${d}`;
  let s = `(${d.slice(0, 3)}) ${d.slice(3, 6)}`;
  if (d.length > 6) s += ` ${d.slice(6, 8)}`;
  if (d.length > 8) s += ` ${d.slice(8, 10)}`;
  return s;
}

/** Her turlu yazimi gorunen bicime cevirir: "+905324931477" -> "(532) 493 14 77" */
export function formatTrPhone(raw: string | null | undefined): string {
  return groupTrDigits(nationalDigits(raw ?? ""));
}
