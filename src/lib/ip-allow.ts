/**
 * Yonetici paneline IP kisiti (ADMIN_ALLOWED_IPS="85.10.20.30, 10.0.0.0/8, 2a02:...").
 * Bos/tanimsizsa kisit yoktur. IPv4 icin CIDR desteklenir; IPv6 tam adres olarak karsilastirilir.
 * Saf modul (proxy ve sunucu tarafinda kullanilir).
 */
function ipv4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!;
}

const normalize = (ip: string) => ip.trim().toLowerCase().replace(/^::ffff:/, "");

export function parseAllowList(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function ipAllowed(ip: string, list: string[]): boolean {
  if (list.length === 0) return true;
  const addr = normalize(ip);
  for (const entry of list) {
    const [base, bitsRaw] = entry.split("/");
    if (bitsRaw === undefined) {
      if (normalize(base!) === addr) return true;
      continue;
    }
    const bits = Number(bitsRaw);
    const a = ipv4ToInt(addr);
    const b = ipv4ToInt(normalize(base!));
    if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if (((a & mask) >>> 0) === ((b & mask) >>> 0)) return true;
  }
  return false;
}
