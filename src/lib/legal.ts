/**
 * Yasal metinlerde gecen sirket bilgileri (ortam degiskenlerinden). Tanimli degilse koseli parantezli
 * yer tutucu gorunur ve yonetici panelinde uyari cikar. Metinler sablondur: yayina almadan once
 * bir hukukcuya kontrol ettirin.
 */
export const TERMS_VERSION = "2026-11";

export function legalInfo() {
  const v = (k: string, ph: string) => process.env[k]?.trim() || ph;
  return {
    company: v("LEGAL_COMPANY_NAME", "[Şirket unvanı]"),
    address: v("LEGAL_ADDRESS", "[Şirket adresi]"),
    email: v("LEGAL_EMAIL", "[kvkk@alanadiniz.com]"),
    mersis: v("LEGAL_MERSIS", "[MERSİS no]"),
    brand: "Berber Randevu",
    updated: "24 Kasım 2026",
  };
}

/** Uretimde yasal bilgiler girilmis mi (yonetici paneli sistem kontrolu) */
export const legalConfigured = () => !!(process.env.LEGAL_COMPANY_NAME && process.env.LEGAL_ADDRESS && process.env.LEGAL_EMAIL);
