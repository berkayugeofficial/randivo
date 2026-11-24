/**
 * Sifre sifirlama fonksiyonlari - gercek Postgres, app_user rolu.
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
const email = `reset-${sfx}@test.local`;
let U: { tenant_id: string; user_id: string };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const create = async (token: string, mail = email) => app`select * from auth_create_reset(${mail}, ${sha(token)}, 30)`;
const find = async (token: string) => (await app`select * from auth_find_reset(${sha(token)})`)[0];
const consume = async (token: string, hash = "yeni-ozet") => (await app`select * from auth_consume_reset(${sha(token)}, ${hash})`)[0];
const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${U.tenant_id}, true)`;
    return fn(tx);
  }) as Promise<R>;

beforeAll(async () => {
  [U] = (await app`select * from register_tenant(${"Sifre Test"}, ${"pw-" + sfx}, ${email}, ${"Mehmet Usta"}, ${"eski-ozet"})`) as unknown as [typeof U];
});

afterAll(async () => {
  await app.end();
});

describe("sifre sifirlama", () => {
  it("kayitli olmayan e-posta icin hicbir sey olusturmaz", async () => {
    const rows = await create(newToken(), `yok-${sfx}@test.local`);
    expect(rows.length).toBe(0);
  });

  it("e-posta buyuk/kucuk harf duyarsiz eslesir ve sadece maskeli e-posta gosterilir", async () => {
    const t = newToken();
    const rows = await create(t, email.toUpperCase());
    expect(rows[0]).toMatchObject({ user_id: U.user_id, name: "Mehmet Usta" });
    const f = await find(t);
    expect(f!.email_hint).toBe(`re•••@test.local`);
  });

  it("sifreyi degistirir, kilidi kaldirir, tum oturumlari kapatir ve tek kullanimliktir", async () => {
    await asTenant((tx) => tx`insert into sessions (user_id, tenant_id, token_hash, expires_at) values (${U.user_id}, ${U.tenant_id}, ${"s-" + sfx}, now() + interval '1 day')`);
    const t = newToken();
    await create(t);
    expect(await consume(t, "yeni-ozet-1")).toMatchObject({ user_id: U.user_id });
    const [u] = await app`select * from auth_find_user(${email})`;
    expect(u).toMatchObject({ password_hash: "yeni-ozet-1", failed_logins: 0, locked_until: null });
    const sessions = await asTenant((tx) => tx`select id from sessions where user_id = ${U.user_id}`);
    expect(sessions.length).toBe(0);
    // ikinci kullanim reddedilir
    expect(await consume(t, "baska")).toBeUndefined();
    expect(await find(t)).toBeUndefined();
    const audit = await asTenant((tx) => tx`select action from audit_logs where action = 'auth.password_reset'`);
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("yeni baglanti istenince eski baglanti gecersiz olur", async () => {
    const old = newToken();
    const fresh = newToken();
    await create(old);
    await create(fresh);
    expect(await find(old)).toBeUndefined();
    expect(await consume(old)).toBeUndefined();
    expect(await find(fresh)).toBeDefined();
  });

  it("suresi dolmus baglanti kullanilamaz", async () => {
    const t = newToken();
    await create(t);
    // Uygulama rolu tabloyu degistiremez; sure dolumunu yonetici baglantisiyla taklit et
    await expect(app`update password_resets set expires_at = now() - interval '1 minute'`).rejects.toThrow(/permission denied/);
    const admin = postgres(process.env.DATABASE_URL_ADMIN!, { max: 1, onnotice: () => {} });
    try {
      await admin`update password_resets set expires_at = now() - interval '1 minute' where token_hash = ${sha(t)}`;
    } finally {
      await admin.end();
    }
    expect(await find(t)).toBeUndefined();
    expect(await consume(t)).toBeUndefined();
    expect(await consume(newToken())).toBeUndefined();
  });

  it("uygulama rolu sifirlama tablosunu okuyamaz", async () => {
    await expect(app`select * from password_resets`).rejects.toThrow(/permission denied/);
  });
});
