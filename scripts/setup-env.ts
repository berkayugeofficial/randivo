// .env.local dosyasini guvenli rastgele degerlerle olusturur (varsa dokunmaz).
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const file = ".env.local";
if (existsSync(file)) {
  console.log(".env.local zaten var, degistirilmedi.");
  process.exit(0);
}
const pw = () => randomBytes(24).toString("base64url");
const adminPw = pw();
const appPw = pw();
const vapid = generateVAPIDKeys();
const content = `# Otomatik olusturuldu. Bu dosyayi asla paylasmayin / commit etmeyin.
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
`;
writeFileSync(file, content, { mode: 0o600 });
console.log(".env.local olusturuldu.");
