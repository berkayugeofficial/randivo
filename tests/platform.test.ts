/**
 * Yazilim yonetici paneli: davetli kayit, salon onayi, hata kayitlari (gercek Postgres, app_user rolu)
 * ve saf saglik/katalog fonksiyonlari.
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { salonHealth, type SalonStats } from "../src/lib/salon-health";
import { scrubMessage, scrubPath, smsErrorCode } from "../src/lib/error-catalog";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const tok = () => randomBytes(32).toString("base64url");

afterAll(async () => {
  // Test salonlari yonetici panelinde "onay bekleyen" olarak kalmasin
  const left = await app`select id from platform_tenants() where status = 'pending' and slug like ${"dv-%-" + sfx}`;
  for (const t of left) await app`select * from platform_set_tenant_status(${null}::uuid, ${t.id}::uuid, ${"active"}, ${null})`;
  const open = await app`select id from platform_invites_list(500) where note = ${"Test " + sfx} and used_at is null and revoked_at is null`;
  for (const i of open) await app`select platform_invite_revoke(${null}::uuid, ${i.id}::uuid)`;
  await app.end();
});

const invite = async (token: string) => app`select * from platform_invite_create(${null}::uuid, ${sha(token)}, ${"Test " + sfx}, ${24})`;
const register = (token: string, n: string) =>
  app`select * from register_tenant_with_invite(${sha(token)}, ${"Davet Salon " + n}, ${"dv-" + n + "-" + sfx}, ${`dv-${n}-${sfx}@test.local`}, ${"Ali"}, ${"ozet"})`;
const code = (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code);
const asTenant = <R>(tenantId: string, fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  }) as Promise<R>;

describe("davetli kayit ve onay", () => {
  it("davet tek kullanimlik; salon onay bekliyor olarak acilir", async () => {
    const t = tok();
    await invite(t);
    expect((await app`select * from invite_check(${sha(t)})`).length).toBe(1);

    const [ids] = await register(t, "a");
    const tenantId = ids!.tenant_id as string;
    const [row] = await asTenant(tenantId, (tx) => tx`select status from tenants where id = ${tenantId}`);
    expect(row!.status).toBe("pending");

    expect(await code(register(t, "b"))).toBe("IV001");
    expect((await app`select * from invite_check(${sha(t)})`).length).toBe(0);
  });

  it("gecersiz ya da iptal edilmis davetle kayit olunamaz", async () => {
    expect(await code(register(tok(), "c"))).toBe("IV001");
    const t = tok();
    const [inv] = await invite(t);
    await app`select platform_invite_revoke(${null}::uuid, ${inv!.id}::uuid)`;
    expect(await code(register(t, "d"))).toBe("IV001");
  });

  it("e-posta cakismasinda davet harcanmaz", async () => {
    const t1 = tok();
    await invite(t1);
    await register(t1, "e");
    const t2 = tok();
    await invite(t2);
    // Ayni kisa ad / e-posta: 23505, davet hala gecerli
    expect(await code(register(t2, "e"))).toBe("23505");
    expect((await app`select * from invite_check(${sha(t2)})`).length).toBe(1);
  });

  it("salon kendi durumunu degistiremez; onay bekleyen salonun online sayfasi kapali", async () => {
    const t = tok();
    await invite(t);
    const [ids] = await register(t, "f");
    const tenantId = ids!.tenant_id as string;
    const slug = `dv-f-${sfx}`;
    await asTenant(tenantId, (tx) => tx`update tenants set online_booking_enabled = true where id = ${tenantId}`);
    expect(await code(asTenant(tenantId, (tx) => tx`update tenants set status = 'active' where id = ${tenantId}`))).toBe("42501");
    expect((await app`select * from public_find_tenant(${slug})`).length).toBe(0);

    const [r] = await app`select * from platform_set_tenant_status(${null}::uuid, ${tenantId}::uuid, ${"active"}, ${null})`;
    expect(r).toMatchObject({ owner_email: `dv-f-${sfx}@test.local`, old_status: "pending" });
    expect((await app`select * from public_find_tenant(${slug})`).length).toBe(1);

    await app`select * from platform_set_tenant_status(${null}::uuid, ${tenantId}::uuid, ${"suspended"}, ${"Odeme bekleniyor"})`;
    expect((await app`select * from public_find_tenant(${slug})`).length).toBe(0);
    expect(await code(app`select * from platform_set_tenant_status(${null}::uuid, ${tenantId}::uuid, ${"pending"}, ${null})`)).toBe("22023");
    await app`select * from platform_set_tenant_status(${null}::uuid, ${tenantId}::uuid, ${"active"}, ${null})`;
  });

  it("uygulama rolu platform tablolarini dogrudan okuyamaz", async () => {
    for (const t of ["platform_admins", "platform_admin_sessions", "platform_invites", "system_logs", "platform_audit"]) {
      const rows = await app.unsafe(`select * from ${t}`).catch(() => null);
      // RLS zorunlu ve politika yok: ya hata ya da bos sonuc
      expect(rows === null || rows.length === 0).toBe(true);
    }
  });
});

describe("hata kayitlari", () => {
  const rec = (msg: string) =>
    app`select * from system_log_record(${"error"}, ${"test." + sfx}, ${"test"}, ${msg}, ${JSON.stringify({ a: 1 })}::jsonb, ${null}::uuid, ${1})`;

  it("ayni hata tek satirda toplanir; cozulunce yeni kayit acilir", async () => {
    const [a] = await rec("ilk");
    const [b] = await rec("ikinci");
    expect(a!.is_new).toBe(true);
    expect(b!.is_new).toBe(false);
    expect(b!.id).toBe(a!.id);
    const open = (await app`select * from platform_logs(${false}, ${500})`).filter((l) => l.code === "test." + sfx);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ count: 2, message: "ikinci" });

    await app`select platform_log_resolve(${null}::uuid, ${a!.id}::uuid)`;
    const [c] = await rec("tekrar");
    expect(c!.is_new).toBe(true);
    expect(c!.id).not.toBe(a!.id);
    await app`select platform_log_resolve(${null}::uuid, ${c!.id}::uuid)`; // yonetici panelinde test kaydi acik kalmasin
  });
});

describe("saglik ve katalog (saf)", () => {
  const base: SalonStats = {
    staffActive: 1, servicesActive: 2, hoursRows: 6, smsEnabled: true, smsSent7d: 10, smsFailed7d: 0, openCritical: 0, openError: 0,
  };

  it("sorunsuz salon saglikli", () => {
    expect(salonHealth(base, { smsReady: true })).toEqual({ level: "ok", issues: [] });
  });

  it("berber/hizmet/saat yoksa, SMS ayari yoksa ya da SMS'ler cogunlukla gitmiyorsa sorun var", () => {
    expect(salonHealth({ ...base, servicesActive: 0 }, { smsReady: true }).level).toBe("bad");
    expect(salonHealth({ ...base, staffActive: 0 }, { smsReady: true }).level).toBe("bad");
    expect(salonHealth({ ...base, hoursRows: 0 }, { smsReady: true }).level).toBe("bad");
    expect(salonHealth({ ...base, smsSent7d: 1, smsFailed7d: 4 }, { smsReady: true }).level).toBe("bad");
    expect(salonHealth(base, { smsReady: false }).level).toBe("bad");
    expect(salonHealth({ ...base, openCritical: 1 }, { smsReady: true }).level).toBe("bad");
  });

  it("kismi sorunlar dikkat; SMS kapaliysa SMS ayari onemsiz", () => {
    expect(salonHealth({ ...base, smsFailed7d: 1 }, { smsReady: true }).level).toBe("warn");
    expect(salonHealth({ ...base, openError: 2 }, { smsReady: true }).level).toBe("warn");
    expect(salonHealth({ ...base, smsEnabled: false }, { smsReady: false }).level).toBe("ok");
  });

  it("Netgsm hata kodlari dogru katalog satirina eslenir", () => {
    expect(smsErrorCode("Netgsm kod 30")).toBe("sms.auth");
    expect(smsErrorCode("Netgsm kod 40: baslik")).toBe("sms.header");
    expect(smsErrorCode("Netgsm kod 51")).toBe("sms.iys");
    expect(smsErrorCode("Netgsm kod 85")).toBe("sms.provider");
    expect(smsErrorCode("Netgsm HTTP 503")).toBe("sms.provider");
    expect(smsErrorCode("SMS saglayicisi ayarlanmamis (...)")).toBe("sms.config");
    expect(smsErrorCode("sadece Turkiye cep numaralarina SMS gonderilir")).toBeNull();
    expect(smsErrorCode("fetch failed")).toBe("sms.network");
  });

  it("log mesajindan kisisel veri ve anahtarlar temizlenir", () => {
    const s = scrubMessage("ali@ornek.com +90 532 123 45 67 token=abc " + "x".repeat(40));
    expect(s).not.toContain("ali@ornek.com");
    expect(s).not.toContain("532 123");
    expect(s).not.toContain("x".repeat(40));
    expect(s).toContain("token=[gizli]");
    expect(scrubPath("/randevum/" + "a".repeat(43) + "?x=1")).toBe("/randevum/:jeton");
  });
});
