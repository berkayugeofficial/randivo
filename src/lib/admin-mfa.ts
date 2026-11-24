import "server-only";
import { sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db/client";
import { sha256 } from "./auth";
import { decryptSecret, encryptSecret } from "./crypto";
import { generateBackupCodes, generateSecret, normalizeBackupCode, otpauthUri, verifyTotp } from "./totp";

/** Yonetici iki adimli giris islemleri. Gizli anahtar veritabaninda AES-256-GCM ile sifreli durur. */

async function getTotp(adminId: string) {
  const [r] = await db.execute<{ secret_enc: string | null; enabled: boolean }>(sql`select * from admin_totp_get(${adminId}::uuid)`);
  return r ?? { secret_enc: null, enabled: false };
}

/** Kurulum ekrani: bekleyen anahtar yoksa uretir. QR (SVG data URL) ve elle girilecek anahtari dondurur. */
export async function pendingSetup(adminId: string, email: string) {
  const t = await getTotp(adminId);
  if (t.enabled) return null;
  let secret = t.secret_enc ? decryptSecret(t.secret_enc) : null;
  if (!secret) {
    secret = generateSecret();
    await db.execute(sql`select admin_totp_set_pending(${adminId}::uuid, ${encryptSecret(secret)})`);
  }
  const uri = otpauthUri(secret, email);
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return { secret, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
}

/** Authenticator kodunu dogrular; ayni kod ikinci kez kabul edilmez. enable: kurulumu tamamlar. */
export async function verifyAdminCode(adminId: string, code: string, enable: boolean): Promise<boolean> {
  const t = await getTotp(adminId);
  if (!t.secret_enc || (!enable && !t.enabled)) return false;
  const step = verifyTotp(decryptSecret(t.secret_enc), code);
  if (step === null) return false;
  const [r] = await db.execute<{ ok: boolean }>(sql`select admin_totp_use_step(${adminId}::uuid, ${step}, ${enable}) as ok`);
  return r?.ok === true;
}

export async function useBackupCode(adminId: string, code: string): Promise<boolean> {
  const n = normalizeBackupCode(code);
  if (n.length !== 8) return false;
  const [r] = await db.execute<{ ok: boolean }>(sql`select admin_backup_code_use(${adminId}::uuid, ${sha256(n)}) as ok`);
  return r?.ok === true;
}

/** Yeni yedek kodlar uretir (eskiler gecersiz olur). Kodlar sadece bir kez gosterilir; ozetleri saklanir. */
export async function issueBackupCodes(adminId: string): Promise<string[]> {
  const codes = generateBackupCodes();
  const hashes = codes.map((c) => sha256(normalizeBackupCode(c)));
  // Dizi parametresi drizzle'da kayit (record) olarak acilir; ozetler (hex) virgulle tek metin olarak gider
  await db.execute(sql`select admin_backup_codes_replace(${adminId}::uuid, string_to_array(${hashes.join(",")}, ','))`);
  return codes;
}

export async function backupCodesLeft(adminId: string): Promise<number> {
  const [r] = await db.execute<{ n: number }>(sql`select admin_backup_codes_left(${adminId}::uuid) as n`);
  return Number(r?.n ?? 0);
}
