// SMS metni ve numara bicimi (saf fonksiyonlar; kolay test edilir).

/**
 * Turkce karakterli (Netgsm "TR" kodlamasi) tek SMS siniri. Bu sinirin altinda kalinirsa mesaj tek parca
 * (tek ucret) gider. Saglayiciya gore 150-160 arasidir; guvenli tarafta kalinir.
 */
export const SMS_SINGLE_LIMIT = 150;

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/**
 * Hatirlatma SMS'i. Tek SMS'e sigmazsa sirayla: tarihin kisa hali ("26 Kasım"), sonra salon adinin
 * son kelimeleri atilir (kelime ortasindan asla kesilmez). Yine sigmazsa okunakli kalsin diye salon adi
 * tam birakilir ve mesaj 2 SMS olur.
 * dayText: "bugün", "yarın" ya da "26 Kasım Perşembe"; dayShort: "26 Kasım" (verilmezse dayText).
 */
export function smsReminderText(p: { name: string; salon: string; dayText: string; dayShort?: string; time: string; link: string }): string {
  const build = (day: string, salon: string) =>
    `${firstName(p.name).slice(0, 15)}, ${day} ${p.time} ${salon} randevunuz var. Onay/iptal: ${p.link}`;
  const short = p.dayShort ?? p.dayText;
  const full = build(p.dayText, p.salon);
  if (full.length <= SMS_SINGLE_LIMIT) return full;
  const shortDay = build(short, p.salon);
  if (shortDay.length <= SMS_SINGLE_LIMIT) return shortDay;
  const words = p.salon.trim().split(/\s+/);
  for (let n = words.length - 1; n >= 1; n--) {
    const t = build(short, words.slice(0, n).join(" "));
    if (t.length <= SMS_SINGLE_LIMIT) return t;
  }
  return shortDay;
}

/** Randevu gunu, mesajin gonderildigi gune gore: "bugün", "yarın" ya da uzun tarih ("27 Kasım Cuma") */
export function relativeDayText(p: { day: string; today: string; tomorrow: string; long: string }): string {
  return p.day === p.today ? "bugün" : p.day === p.tomorrow ? "yarın" : p.long;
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
