// Sifreli yedek kopyasini (.sql.gz.enc) acar: npm run db:backup-decrypt -- <dosya.enc> [cikti.sql.gz]
// Anahtar .env.local icindeki BACKUP_ENCRYPTION_KEY (bilgisayar bozulursa sifre yoneticinizdeki kopyasi gerekir:
// BACKUP_ENCRYPTION_KEY=... diye ortam degiskeni olarak verin).
// Sonra: gunzip -c cikti.sql.gz | psql "$DATABASE_URL_ADMIN"   (once bos bir veritabaninda deneyin)
import { config } from "dotenv";
import { createDecipheriv } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

config({ path: ".env.local", quiet: true });
const [input, output = input?.replace(/\.enc$/, "")] = process.argv.slice(2);
if (!input || input === output) {
  console.error("Kullanim: npm run db:backup-decrypt -- <dosya.sql.gz.enc> [cikti.sql.gz]");
  process.exit(1);
}
const key = Buffer.from(process.env.BACKUP_ENCRYPTION_KEY ?? "", "base64");
if (key.length !== 32) {
  console.error("BACKUP_ENCRYPTION_KEY eksik ya da hatali (32 bayt, base64)");
  process.exit(1);
}
const buf = readFileSync(input);
if (buf.subarray(0, 5).toString() !== "RNDV1") {
  console.error("Bu dosya Randivo sifreli yedegi degil");
  process.exit(1);
}
const d = createDecipheriv("aes-256-gcm", key, buf.subarray(5, 17));
d.setAuthTag(buf.subarray(buf.length - 16));
try {
  writeFileSync(output!, Buffer.concat([d.update(buf.subarray(17, buf.length - 16)), d.final()]), { mode: 0o600 });
} catch {
  console.error("Cozulemedi: anahtar yanlis ya da dosya bozuk");
  process.exit(1);
}
console.log(`Acildi: ${output}`);
