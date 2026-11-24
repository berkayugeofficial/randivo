// Veritabani yedegi: sikistirilmis SQL dokumu (backups/berber-YYYYMMDD-HHMM.sql.gz), son N tanesi saklanir.
//   npm run db:backup            -> yedek al
//   BACKUP_DIR=/yedek BACKUP_KEEP=30 npm run db:backup
// Her gun calisacak sekilde zamanlayin (cron / Gorev Zamanlayici). Basarili her yedek yonetici panelinde
// "Yedekleme" satirinda gorunur; 26 saattir yedek alinmadiysa uyari cikar.
// Geri yukleme: gunzip -c backups/<dosya>.sql.gz | psql "$DATABASE_URL_ADMIN"   (once bos bir veritabaninda deneyin)
// pg_dump bilgisayarda yoksa yerel Docker veritabanindan alinir (docker compose exec db pg_dump).
import { config } from "dotenv";
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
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
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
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
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
