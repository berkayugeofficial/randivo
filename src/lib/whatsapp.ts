/**
 * WhatsApp "tikla-sohbet et" baglantilari (wa.me). Mesaj musterinin telefonunda/ bilgisayarda
 * WhatsApp'ta hazir yazilmis olarak acilir; gondermeden once duzenlenebilir. API anahtari gerekmez, ucretsizdir.
 */
export function waLink(phoneE164: string, text?: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** link verilirse musteri randevusunu bu baglantidan onaylayip iptal edebilir */
export function reminderMessage(p: { name: string; salon: string; dayLong: string; time: string; service: string; link?: string }) {
  return `Merhaba ${firstName(p.name)}, ${p.salon} olarak ${p.dayLong} saat ${p.time} ${p.service} randevunuzu hatırlatmak isteriz. ` +
    (p.link
      ? `Onaylamak, saatini değiştirmek veya iptal etmek için: ${p.link}`
      : `Gelemeyecekseniz lütfen bize haber verin. Görüşmek üzere!`);
}

export function greetingMessage(p: { name: string; salon: string }) {
  return `Merhaba ${firstName(p.name)}, ${p.salon} olarak yazıyoruz. `;
}

/** Tamamlanan randevudan sonra Google yorum istegi (berberin kendi WhatsApp'indan gider) */
export function reviewMessage(p: { name: string; salon: string; link: string }) {
  return `Merhaba ${firstName(p.name)}, ${p.salon} olarak bizi tercih ettiğiniz için teşekkür ederiz! ` +
    `Memnun kaldıysanız Google'da birkaç kelimelik bir yorum bize çok yardımcı olur: ${p.link}`;
}
