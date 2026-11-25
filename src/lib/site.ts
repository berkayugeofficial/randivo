/**
 * Tanitim sitesi ayarlari. "Davet iste" butonlari bu tek adrese gider.
 * WhatsApp numarasi ya da e-posta belli olunca sadece burayi degistirin, or.:
 *   "https://wa.me/905xxxxxxxxx?text=Randivo%20daveti%20istiyorum"  ya da  "mailto:merhaba@randivo.tr"
 * Simdilik yer tutucu: davetle kayit bilgisini anlatan /kayit sayfasi.
 */
export const INVITE_HREF = "/kayit";
export const INVITE_EXTERNAL = INVITE_HREF.startsWith("http");
