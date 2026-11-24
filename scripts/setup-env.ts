// .env.local dosyasini guvenli rastgele degerlerle olusturur; dosya varsa sadece eksik anahtarlari ekler.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const file = ".env.local";
const pw = () => randomBytes(24).toString("base64url");

if (!existsSync(file)) {
  const adminPw = pw();
  const appPw = pw();
  const vapid = generateVAPIDKeys();
  writeFileSync(
    file,
    `# Otomatik olusturuldu. Bu dosyayi asla paylasmayin / commit etmeyin.
POSTGRES_PASSWORD=${adminPw}
APP_DB_PASSWORD=${appPw}
# Yonetici baglantisi: sadece migration icin
DATABASE_URL_ADMIN=postgres://postgres:${adminPw}@127.0.0.1:5440/berber
# Uygulama baglantisi: RLS'e tabi, yetkisi kisitli rol
DATABASE_URL=postgres://app_user:${appPw}@127.0.0.1:5440/berber
APP_ORIGIN=http://localhost:3000
VAPID_SUBJECT=mailto:admin@example.com
VAPID_PRIVATE_KEY=${vapid.privateKey}
NEXT_PUBLIC_VAPID_PUBLIC_KEY=${vapid.publicKey}
`,
    { mode: 0o600 },
  );
  console.log(".env.local olusturuldu.");
}

// Sonradan eklenen anahtarlar (eski kurulumlarda da tamamlanir)
const current = readFileSync(file, "utf8");
const extra: [string, string, string][] = [
  ["CRON_SECRET", randomBytes(32).toString("base64url"), "Zamanlanmis gorevler (hatirlatma aramalari) icin gizli anahtar"],
  ["APP_ENCRYPTION_KEY", randomBytes(32).toString("base64"), "Veritabanindaki ucuncu taraf API anahtarlarini sifreler (AES-256-GCM). Degistirirseniz kayitli anahtarlar okunamaz."],
  ["LINK_SECRET", randomBytes(32).toString("base64url"), "Musteriye SMS/WhatsApp ile giden randevu baglantilarini imzalar. Degistirirseniz eski baglantilar calismaz."],
  ["SMS_DRY_RUN", "1", "1: SMS'ler gonderilmez, sadece loglanir. Netgsm ayarlarini girdikten sonra 0 yapin."],
];
for (const [k, v, comment] of extra) {
  if (new RegExp(`^${k}=`, "m").test(current)) continue;
  appendFileSync(file, `\n# ${comment}\n${k}=${v}\n`);
  console.log(`${k} eklendi.`);
}
