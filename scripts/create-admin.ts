// Yazilim yoneticisi hesabi olusturur ya da sifresini yeniler.
//   npm run admin:create -- --email sen@ornek.com --name "Adin Soyadin"
// Telefonu ve yedek kodlari kaybettiyseniz iki adimli girisi sifirlamak icin: --reset-2fa
// (bir sonraki giriste yeniden kurulur)
// Sifre ekranda gorunmeden sorulur (ya da ADMIN_PASSWORD ortam degiskeninden okunur).
// Yonetici veritabani baglantisi (DATABASE_URL_ADMIN) ile calisir; uygulama bu islemi yapamaz.
import { config } from "dotenv";
import { hash } from "@node-rs/argon2";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("Sifre girilemiyor: terminalde calistirin ya da ADMIN_PASSWORD verin.");
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let pw = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          return resolve(pw);
        }
        if (c === "\u0003") process.exit(1); // Ctrl+C
        if (c === "\u007f" || c === "\b") pw = pw.slice(0, -1);
        else pw += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const adminUrl = process.env.DATABASE_URL_ADMIN;
  if (!adminUrl) throw new Error("DATABASE_URL_ADMIN tanimli degil (.env.local)");
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Kullanim: npm run admin:create -- --email sen@ornek.com --name "Ad Soyad"');
  if (!name) throw new Error("--name gerekli");

  const pw = process.env.ADMIN_PASSWORD ?? (await askHidden("Sifre (en az 12 karakter, harf ve rakam): "));
  if (pw.length < 12 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) throw new Error("Sifre en az 12 karakter olmali ve harf ile rakam icermeli.");
  if (!process.env.ADMIN_PASSWORD) {
    const again = await askHidden("Sifre (tekrar): ");
    if (again !== pw) throw new Error("Sifreler ayni degil.");
  }

  const passwordHash = await hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const sql = postgres(adminUrl, { max: 1, onnotice: () => {} });
  try {
    const [r] = await sql`
      insert into platform_admins (email, name, password_hash) values (${email}, ${name}, ${passwordHash})
      on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash, failed_logins = 0, locked_until = null
      returning (xmax = 0) as created`;
    // Sifre yenilendiyse acik oturumlar kapanir
    if (!r!.created) await sql`delete from platform_admin_sessions where admin_id = (select id from platform_admins where email = ${email})`;
    if (process.argv.includes("--reset-2fa")) {
      await sql`update platform_admins set totp_secret_enc = null, totp_enabled_at = null, totp_last_step = null where email = ${email}`;
      await sql`delete from platform_admin_backup_codes where admin_id = (select id from platform_admins where email = ${email})`;
      console.log("Iki adimli giris sifirlandi; ilk giriste yeniden kurulacak.");
    }
    console.log(r!.created ? `Yonetici olusturuldu: ${email}` : `Yonetici sifresi yenilendi: ${email}`);
    console.log("Giris: /yonetici/giris");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
