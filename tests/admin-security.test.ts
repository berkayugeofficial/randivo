/**
 * Yonetici guvenligi: TOTP (RFC 6238 test vektoru), IP kisiti, ve veritabani tarafi
 * (kod tekrar kullanimi, yedek kod, yarim/tam oturum, hareketsizlik).
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ipAllowed, parseAllowList } from "../src/lib/ip-allow";
import { base32Decode, base32Encode, generateBackupCodes, normalizeBackupCode, totpAt, verifyTotp } from "../src/lib/totp";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const owner = postgres(process.env.DATABASE_URL_ADMIN!, { max: 1, onnotice: () => {} });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const email = `guvenlik-${Math.random().toString(36).slice(2, 8)}@test.local`;
let adminId: string;

beforeAll(async () => {
  [{ id: adminId }] = (await owner`insert into platform_admins (email, name, password_hash) values (${email}, ${"Test"}, ${"ozet"}) returning id`) as unknown as [{ id: string }];
});

afterAll(async () => {
  await owner`delete from platform_admins where email = ${email}`;
  await app.end();
  await owner.end();
});

describe("TOTP", () => {
  // RFC 6238 Ek B: anahtar "12345678901234567890", T=59 sn -> 94287082 (6 hane: 287082)
  const secret = base32Encode(Buffer.from("12345678901234567890"));

  it("RFC test vektorunu uretir", () => {
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(totpAt(secret, 1)).toBe("287082");
    expect(base32Decode(secret).toString()).toBe("12345678901234567890");
  });

  it("bir onceki/sonraki adimi kabul eder, daha eskisini ve bicimsiz kodu reddeder", () => {
    const now = 1_000_000 * 30_000;
    const step = 1_000_000;
    expect(verifyTotp(secret, totpAt(secret, step), now)).toBe(step);
    expect(verifyTotp(secret, totpAt(secret, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(secret, totpAt(secret, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(secret, totpAt(secret, step - 3), now)).toBeNull();
    expect(verifyTotp(secret, "12345", now)).toBeNull();
    expect(verifyTotp(secret, "abcdef", now)).toBeNull();
  });

  it("yedek kodlar benzersiz ve normallestirilebilir", () => {
    const codes = generateBackupCodes();
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(normalizeBackupCode(" ABCD-efgh ")).toBe("abcdefgh");
  });
});

describe("IP kisiti", () => {
  it("bos liste herkese acik; tam adres ve IPv4 CIDR eslesir", () => {
    expect(ipAllowed("1.2.3.4", parseAllowList(""))).toBe(true);
    const list = parseAllowList("85.10.20.30, 10.0.0.0/8, 2a02:ff::1");
    expect(ipAllowed("85.10.20.30", list)).toBe(true);
    expect(ipAllowed("::ffff:85.10.20.30", list)).toBe(true);
    expect(ipAllowed("10.200.3.4", list)).toBe(true);
    expect(ipAllowed("11.0.0.1", list)).toBe(false);
    expect(ipAllowed("2A02:FF::1", list)).toBe(true);
    expect(ipAllowed("unknown", list)).toBe(false);
  });
});

describe("yonetici oturumu ve iki adimli giris (veritabani)", () => {
  it("ayni kod adimi ikinci kez kabul edilmez; kurulmadan dogrulama yapilamaz", async () => {
    const use = (step: number, enable: boolean) => app`select admin_totp_use_step(${adminId}::uuid, ${step}, ${enable}) as ok`.then((r) => r[0]!.ok);
    expect(await use(100, false)).toBe(false); // anahtar yok
    await app`select admin_totp_set_pending(${adminId}::uuid, ${"v1.x.y.z"})`;
    expect(await use(100, false)).toBe(false); // henuz etkin degil
    expect(await use(100, true)).toBe(true); // kurulum
    expect(await use(100, false)).toBe(false); // tekrar kullanim
    expect(await use(99, false)).toBe(false); // eski adim
    expect(await use(101, false)).toBe(true);
    // Etkinken yeni anahtar yazilamaz
    expect((await app`select admin_totp_set_pending(${adminId}::uuid, ${"v1.a.b.c"}) as ok`)[0]!.ok).toBe(false);
  });

  it("yedek kod tek kullanimlik", async () => {
    await app`select admin_backup_codes_replace(${adminId}::uuid, ${[sha("aaaabbbb"), sha("ccccdddd")]}::text[])`;
    const use = (c: string) => app`select admin_backup_code_use(${adminId}::uuid, ${sha(c)}) as ok`.then((r) => r[0]!.ok);
    expect(await use("aaaabbbb")).toBe(true);
    expect(await use("aaaabbbb")).toBe(false);
    expect(await use("yanlis00")).toBe(false);
    expect((await app`select admin_backup_codes_left(${adminId}::uuid) as n`)[0]!.n).toBe(1);
  });

  it("yarim oturum kodla tam oturuma yukselir; eski jeton gecersiz olur; hareketsiz tam oturum kapanir", async () => {
    const t1 = randomBytes(32).toString("base64url");
    await app`select admin_session_create(${adminId}::uuid, ${sha(t1)}, ${10}, ${"1.1.1.1"}, ${"ua"}, ${false})`;
    const [s] = await app`select * from admin_session_find(${sha(t1)}, ${30})`;
    expect(s).toMatchObject({ mfa_ok: false, totp_enabled: true });

    const t2 = randomBytes(32).toString("base64url");
    await app`select admin_session_upgrade(${s!.session_id}::uuid, ${sha(t2)}, ${480})`;
    expect((await app`select * from admin_session_find(${sha(t1)}, ${30})`).length).toBe(0);
    expect((await app`select * from admin_session_find(${sha(t2)}, ${30})`)[0]!.mfa_ok).toBe(true);

    await owner`update platform_admin_sessions set last_seen_at = now() - interval '31 minutes' where id = ${s!.session_id}`;
    expect((await app`select * from admin_session_find(${sha(t2)}, ${30})`).length).toBe(0);
  });

  it("uygulama rolu yedek kod tablosunu dogrudan okuyamaz", async () => {
    const rows = await app`select * from platform_admin_backup_codes`.catch(() => null);
    expect(rows === null || rows.length === 0).toBe(true);
  });
});
