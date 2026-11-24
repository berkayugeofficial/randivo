// SMS metni ve numara bicimi (saf fonksiyonlar; kolay test edilir).

/**
 * Turkce karakterli (Netgsm "TR" kodlamasi) tek SMS siniri. Bu sinirin altinda kalinirsa mesaj tek parca
 * (tek ucret) gider. Saglayiciya gore 150-160 arasidir; guvenli tarafta kalinir.
 */
export const SMS_SINGLE_LIMIT = 150;

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/**
 * Hatirlatma SMS'i. Tek SMS'e sigmazsa once gun adi, sonra salon adi kisaltilir.
 * dayText: "yarın", "bugün" ya da "25 Kasım Çarşamba" gibi.
 */
export function smsReminderText(p: { name: string; salon: string; dayText: string; weekday?: string; time: string; link: string }): string {
  const build = (salon: string, withWeekday: boolean) =>
    `${firstName(p.name).slice(0, 15)}, ${p.dayText}${withWeekday && p.weekday ? ` ${p.weekday}` : ""} ${p.time} ${salon} randevunuz var. Onay/iptal: ${p.link}`;
  let text = build(p.salon, true);
  if (text.length > SMS_SINGLE_LIMIT) text = build(p.salon, false);
  for (let len = 24; text.length > SMS_SINGLE_LIMIT && len >= 8; len -= 4) text = build(p.salon.slice(0, len).trim(), false);
  return text;
}

/** E.164 -> Netgsm bicimi (5XXXXXXXXX). Sadece Turkiye cep numaralari; digerleri icin null. */
export function toNetgsmNumber(e164: string): string | null {
  const m = /^\+90(5\d{9})$/.exec(e164);
  return m ? m[1]! : null;
}

/** Netgsm gonderim yaniti kodu -> sonuc. Kaynak: Netgsm resmi JS SDK'sinin hata kodu tablosu. */
export function classifyNetgsmCode(code: string): "ok" | "transient" | "permanent" {
  if (code === "00" || code === "01" || code === "02") return "ok";
  // 80/85: gonderim hiz siniri, 100/101: sistem hatasi
  if (["80", "85", "100", "101"].includes(code)) return "transient";
  // 20: metin hatali, 30: kimlik/IP, 40: baslik tanimsiz, 50/51: IYS, 70: parametre hatasi
  return "permanent";
}

/** n. denemeden sonra beklenecek sure (dk) */
export const smsBackoffMin = (attempts: number) => [5, 15, 45][Math.min(Math.max(attempts - 1, 0), 2)]!;
