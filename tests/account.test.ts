/**
 * Hesap guvenligi: e-posta dogrulama fonksiyonlari (gercek Postgres, app_user rolu) ve cihaz adi.
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deviceLabel } from "../src/lib/device";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
const email = `dogrula-${sfx}@test.local`;
let U: { tenant_id: string; user_id: string };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const create = (token: string, userId = U.user_id) => app`select * from auth_create_email_verification(${userId}::uuid, ${sha(token)}, 1440)`;
const consume = async (token: string) => (await app`select * from auth_consume_email_verification(${sha(token)})`)[0];
const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${U.tenant_id}, true)`;
    return fn(tx);
  }) as Promise<R>;
const verifiedAt = async () => (await asTenant((tx) => tx`select email_verified_at from users where id = ${U.user_id}`))[0]!.email_verified_at;

beforeAll(async () => {
  [U] = (await app`select * from register_tenant(${"Dogrulama Test"}, ${"ev-" + sfx}, ${email}, ${"Ali Usta"}, ${"ozet"})`) as unknown as [typeof U];
});

afterAll(async () => {
  await app.end();
});

describe("e-posta dogrulama", () => {
  it("yeni hesap dogrulanmamis baslar; baglanti kullanicinin kendi adresine olusur", async () => {
    expect(await verifiedAt()).toBeNull();
    const [r] = await create(newToken());
    expect(r).toEqual({ email, name: "Ali Usta" });
  });

  it("yeni baglanti eskisini gecersiz yapar; baglanti tek kullanimlik", async () => {
    const old = newToken();
    await create(old);
    const fresh = newToken();
    await create(fresh);
    expect(await consume(old)).toBeUndefined();
    expect(await consume("yanlis-" + sfx)).toBeUndefined();
    expect(await consume(fresh)).toMatchObject({ user_id: U.user_id, tenant_id: U.tenant_id });
    expect(await verifiedAt()).not.toBeNull();
    expect(await consume(fresh)).toBeUndefined();
  });

  it("dogrulanmis kullanici icin yeni baglanti olusturmaz", async () => {
    expect((await create(newToken())).length).toBe(0);
  });

  it("baglanti gonderildikten sonra e-posta degistiyse eski baglanti calismaz", async () => {
    await asTenant((tx) => tx`update users set email_verified_at = null where id = ${U.user_id}`);
    const t = newToken();
    await create(t);
    await asTenant((tx) => tx`update users set email = ${"yeni-" + email} where id = ${U.user_id}`);
    expect(await consume(t)).toBeUndefined();
    expect(await verifiedAt()).toBeNull();
  });

  it("uygulama rolu dogrulama tablosunu dogrudan okuyamaz", async () => {
    await expect(app`select * from email_verifications`).rejects.toThrow();
  });
});

describe("cihaz adi", () => {
  it("tarayici ve isletim sistemini kisa yazar", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36")).toBe("Chrome · Windows");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari · iPhone");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36 Edg/142.0")).toBe("Edge · Windows");
    expect(deviceLabel("")).toBe("Bilinmeyen cihaz");
  });
});
