// Takvimde randevu basina tek, anlasilir durum etiketi (saf fonksiyonlar; kolay test edilir).

export type StatusTone = "brand" | "ok" | "warn" | "bad" | "neutral" | "ai";
export type DisplayStatus = { label: string; tone: StatusTone };

type Input = {
  status: "booked" | "completed" | "cancelled" | "no_show";
  startsAt: Date;
  confirmedAt: Date | null;
  reminderStatus: string | null;
  smsStatus: string | null;
  waRemindedAt: Date | null;
};

/** "Tamamlandi" dugmesi randevudan bu kadar once gorunur (erken gelen musteri icin) */
export const COMPLETE_EARLY_MIN = 30;

/**
 * Bekleyen randevuda en onemli bilgi one cikar: musteri onayladi mi, hatirlatma gitti mi, ulasilamadi mi.
 * Sira: onay > saati geldi > hatirlatma gonderildi > hatirlatma gitmedi > gonderiliyor > bekliyor.
 */
export function displayStatus(a: Input, now: Date): DisplayStatus {
  if (a.status === "completed") return { label: "Tamamlandı", tone: "ok" };
  if (a.status === "no_show") return { label: "Gelmedi", tone: "warn" };
  if (a.status === "cancelled") return { label: "İptal", tone: "neutral" };

  if (a.confirmedAt || a.reminderStatus === "confirmed") return { label: "Geleceğim dedi", tone: "ok" };
  if (a.startsAt.getTime() <= now.getTime()) return { label: "Saati geldi", tone: "brand" };
  if (a.reminderStatus === "cancelled") return { label: "Telefonda iptal dedi", tone: "bad" };
  if (a.waRemindedAt) return { label: "WhatsApp gitti", tone: "neutral" };
  if (a.smsStatus === "sent") return { label: "SMS gitti", tone: "neutral" };
  if (a.reminderStatus === "reached") return { label: "Hatırlatıldı", tone: "neutral" };
  if (a.smsStatus === "failed") return { label: "SMS gitmedi", tone: "warn" };
  if (a.reminderStatus === "no_answer" || a.reminderStatus === "failed") return { label: "Ulaşılamadı", tone: "warn" };
  if (a.smsStatus === "sending" || a.reminderStatus === "calling") return { label: "Hatırlatılıyor", tone: "ai" };
  if (a.reminderStatus === "opted_out") return { label: "Hatırlatma istemiyor", tone: "neutral" };
  return { label: "Bekliyor", tone: "brand" };
}

/** Bekleyen randevu icin hangi sonuc dugmeleri gosterilir (saati gelmeden "Gelmedi" anlamsiz) */
export function outcomeButtons(startsAt: Date, now: Date): { complete: boolean; noShow: boolean } {
  const t = startsAt.getTime();
  return { complete: now.getTime() >= t - COMPLETE_EARLY_MIN * 60_000, noShow: now.getTime() >= t };
}
