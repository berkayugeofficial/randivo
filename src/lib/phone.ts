/**
 * Telefon numarasini E.164 bicimine cevirir. Turkiye numaralari icin yaygin yazimlari kabul eder:
 * "0532 123 45 67", "532-123-4567", "+90 532 123 45 67", "905321234567".
 * Gecersizse null doner.
 */
export function normalizePhone(input: string, defaultCountry = "90"): string | null {
  const raw = input.trim();
  if (raw.length > 32) return null;
  const hasPlus = raw.startsWith("+");
  let digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (hasPlus) {
    // zaten uluslararasi
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (defaultCountry === "90") {
    if (digits.startsWith("90") && digits.length === 12) {
      // 90XXXXXXXXXX
    } else if (digits.startsWith("0") && digits.length === 11) {
      digits = "90" + digits.slice(1);
    } else if (digits.length === 10) {
      digits = "90" + digits;
    } else {
      return null;
    }
  } else {
    digits = defaultCountry + digits.replace(/^0/, "");
  }
  const e164 = "+" + digits;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null;
}

/** Loglar icin maskeleme: +90532*****67 */
export function maskPhone(phone: string): string {
  if (phone.length < 8) return "***";
  return phone.slice(0, 6) + "*".repeat(phone.length - 8) + phone.slice(-2);
}
