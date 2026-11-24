/**
 * WhatsApp "tikla-sohbet et" baglantilari (wa.me). Mesaj musterinin telefonunda/ bilgisayarda
 * WhatsApp'ta hazir yazilmis olarak acilir; gondermeden once duzenlenebilir. API anahtari gerekmez.
 */
export function waLink(phoneE164: string, text?: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

export function reminderMessage(p: { name: string; salon: string; dayLong: string; time: string; service: string }) {
  return `Merhaba ${firstName(p.name)}, ${p.salon} olarak ${p.dayLong} saat ${p.time} ${p.service} randevunuzu hatırlatmak isteriz. ` +
    `Gelemeyecekseniz lütfen bize haber verin. Görüşmek üzere!`;
}

export function greetingMessage(p: { name: string; salon: string }) {
  return `Merhaba ${firstName(p.name)}, ${p.salon} olarak yazıyoruz. `;
}
