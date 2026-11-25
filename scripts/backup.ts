// Veritabani yedegi: sikistirilmis SQL dokumu (backups/berber-YYYYMMDD-HHMM.sql.gz), son N tanesi saklanir.
//   npm run db:backup            -> yedek al
//   BACKUP_DIR=/yedek BACKUP_KEEP=30 npm run db:backup
// Her gun calisacak sekilde zamanlayin (cron / Gorev Zamanlayici). Basarili her yedek yonetici panelinde
// "Yedekleme" satirinda gorunur; 26 saattir yedek alinmadiysa uyari cikar.
// Geri yukleme: gunzip -c backups/<dosya>.sql.gz | psql "$DATABASE_URL_ADMIN"   (once bos bir veritabaninda deneyin)
// pg_dump bilgisayarda yoksa yerel Docker veritabanindan alinir (docker compose exec db pg_dump).
import { config } from "dotenv";
import { spawn } from "node:child_process";
import { createCipheriv, randomBytes } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });
const adminUrl = process.env.DATABASE_URL_ADMIN;
if (!adminUrl) throw new Error("DATABASE_URL_ADMIN tanimli degil");
const dir = path.resolve(process.env.BACKUP_DIR ?? "backups");
const keep = Math.max(Number(process.env.BACKUP_KEEP ?? 14), 1);

function hasPgDump(): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn("pg_dump", ["--version"], { stdio: "ignore", shell: false });
    p.on("error", () => resolve(false));
    p.on("exit", (c) => resolve(c === 0));
  });
}

async function main() {
  mkdirSync(dir, { recursive: true });
  // Dosya adinda bilgisayarin yerel saati (or. 03:00 yedegi "...-0300"), UTC degil
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  const file = path.join(dir, `berber-${stamp}.sql.gz`);

  const args = ["--no-owner", "--no-privileges", "--clean", "--if-exists"];
  const child = (await hasPgDump())
    ? spawn("pg_dump", [...args, adminUrl!], { stdio: ["ignore", "pipe", "inherit"] })
    : spawn("docker", ["compose", "--env-file", ".env.local", "exec", "-T", "db", "pg_dump", "-U", "postgres", "-d", "berber", ...args], {
        stdio: ["ignore", "pipe", "inherit"],
      });

  const exited = new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (c) => resolve(c ?? 1));
  });
  await pipeline(child.stdout!, createGzip({ level: 9 }), createWriteStream(file, { mode: 0o600 }));
  const code = await exited;
  const size = statSync(file).size;

  const sql = postgres(adminUrl!, { max: 1, onnotice: () => {} });
  try {
    if (code !== 0 || size < 1000) {
      unlinkSync(file);
      await sql`select job_heartbeat_record(${"backup"}, ${false}, ${"{}"}::jsonb, ${`pg_dump cikis kodu ${code}`})`;
      throw new Error(`Yedek alinamadi (pg_dump cikis kodu ${code}).`);
    }
    await sql`select job_heartbeat_record(${"backup"}, ${true}, ${JSON.stringify({ file: path.basename(file), bytes: size })}::jsonb, ${null})`;
  } finally {
    await sql.end();
  }

  // Eski yedekleri temizle
  const old = readdirSync(dir).filter((f) => /^berber-\d{8}-\d{4}\.sql\.gz$/.test(f)).sort().reverse().slice(keep);
  for (const f of old) unlinkSync(path.join(dir, f));
  console.log(`Yedek alindi: ${file} (${(size / 1024).toFixed(0)} KB). Saklanan: en fazla ${keep}.`);

  // Bilgisayar disinda saklanacak SIFRELI kopya (or. OneDrive klasoru). Disk bozulursa veri buradan geri gelir.
  const copyDir = process.env.BACKUP_COPY_DIR;
  if (copyDir) {
    const key = Buffer.from(process.env.BACKUP_ENCRYPTION_KEY ?? "", "base64");
    if (key.length !== 32) throw new Error("BACKUP_COPY_DIR icin 32 baytlik BACKUP_ENCRYPTION_KEY gerekli (base64)");
    mkdirSync(copyDir, { recursive: true });
    const out = path.join(copyDir, `${path.basename(file)}.enc`);
    writeFileSync(out, encryptBackup(readFileSync(file), key), { mode: 0o600 });
    const oldCopies = readdirSync(copyDir).filter((f) => /^berber-\d{8}-\d{4}\.sql\.gz\.enc$/.test(f)).sort().reverse().slice(keep);
    for (const f of oldCopies) unlinkSync(path.join(copyDir, f));
    console.log(`Sifreli kopya: ${out}`);
  }
}

/** Bicim: "RNDV1" + 12 bayt IV + sifreli veri + 16 bayt GCM etiketi. Cozmek icin: npm run db:backup-decrypt */
function encryptBackup(data: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([Buffer.from("RNDV1"), iv, c.update(data), c.final(), c.getAuthTag()]);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
