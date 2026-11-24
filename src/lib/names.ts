// Isim karsilastirma (saf fonksiyon, istemci ve sunucuda kullanilabilir)
const HONORIFICS = new Set(["bey", "hanim", "abi", "abla", "usta", "hoca", "amca", "dayi", "bay", "bayan"]);
const nameTokens = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i")
    .split(/[^a-z0-9]+/).filter((t) => t && !HONORIFICS.has(t));

/**
 * Iki isim ayni kisiyi mi gosteriyor? "Mehmet" ~ "Mehmet Kaya", "Ahmet Bey" ~ "Ahmet Yılmaz".
 * Kisa olanin tum kelimeleri uzun olanda geciyorsa ayni kabul edilir.
 */
export function sameName(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return true;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return short.every((t) => long.includes(t));
}
