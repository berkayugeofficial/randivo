/**
 * Veritabani guvenlik testleri: gercek Postgres'e app_user rolu ile baglanir.
 * Calistirmadan once: npm run db:up && npm run db:migrate
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const suffix = Math.random().toString(36).slice(2, 8);
let A: { tenant_id: string; user_id: string };
let B: { tenant_id: string; user_id: string };

async function asTenant<T>(tenantId: string, fn: (tx: postgres.TransactionSql) => Promise<T>) {
  return app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

beforeAll(async () => {
  [A] = (await app`select * from register_tenant(${"Salon A"}, ${"test-a-" + suffix}, ${`a-${suffix}@test.local`}, ${"Ali"}, ${"x"})`) as unknown as [typeof A];
  [B] = (await app`select * from register_tenant(${"Salon B"}, ${"test-b-" + suffix}, ${`b-${suffix}@test.local`}, ${"Veli"}, ${"x"})`) as unknown as [typeof A];
  await asTenant(B.tenant_id, (tx) => tx`insert into customers (tenant_id, name, phone) values (${B.tenant_id}, 'Gizli Musteri', '+905550000001')`);
});

afterAll(async () => {
  await app.end();
});

describe("kiraci izolasyonu (RLS)", () => {
  it("kiraci baglami olmadan hicbir satir gorunmez", async () => {
    const rows = await app`select count(*)::int as n from customers`;
    expect(rows[0]!.n).toBe(0);
    const t = await app`select count(*)::int as n from tenants`;
    expect(t[0]!.n).toBe(0);
  });

  it("A salonu B salonunun musterilerini goremez", async () => {
    const rows = await asTenant(A.tenant_id, (tx) => tx`select * from customers where phone = '+905550000001'`);
    expect(rows.length).toBe(0);
    const own = await asTenant(B.tenant_id, (tx) => tx`select * from customers where phone = '+905550000001'`);
    expect(own.length).toBe(1);
  });

  it("A salonu B adina kayit ekleyemez", async () => {
    await expect(
      asTenant(A.tenant_id, (tx) => tx`insert into customers (tenant_id, name, phone) values (${B.tenant_id}, 'Saldirgan', '+905550000002')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("A salonu B'nin kayitlarini guncelleyemez/silemez", async () => {
    const upd = await asTenant(A.tenant_id, (tx) => tx`update customers set name = 'hack' where tenant_id = ${B.tenant_id} returning id`);
    expect(upd.length).toBe(0);
    const del = await asTenant(A.tenant_id, (tx) => tx`delete from users where tenant_id = ${B.tenant_id} returning id`);
    expect(del.length).toBe(0);
  });

  it("uygulama rolu RLS'i kapatamaz ve ozel tablolara erisemez", async () => {
    await expect(app`alter table customers disable row level security`).rejects.toThrow();
    await expect(app`select * from rate_limits`).rejects.toThrow(/permission denied/);
    await expect(app`select * from _migrations`).rejects.toThrow(/permission denied/);
    await expect(asTenant(A.tenant_id, (tx) => tx`delete from audit_logs`)).rejects.toThrow(/permission denied/);
  });
});

describe("cift randevu korumasi", () => {
  it("ayni berbere cakisan iki randevu eklenemez", async () => {
    await asTenant(A.tenant_id, async (tx) => {
      const [st] = await tx`select id from staff limit 1`;
      const [svc] = await tx`insert into services (tenant_id, name, duration_min) values (${A.tenant_id}, 'Kesim', 30) returning id`;
      const [c] = await tx`insert into customers (tenant_id, name, phone) values (${A.tenant_id}, 'M', '+905550000003') returning id`;
      await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at)
               values (${A.tenant_id}, ${st!.id}, ${c!.id}, ${svc!.id}, '2030-01-01T10:00Z', '2030-01-01T10:30Z')`;
      await expect(
        tx.savepoint((sp) => sp`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at)
               values (${A.tenant_id}, ${st!.id}, ${c!.id}, ${svc!.id}, '2030-01-01T10:15Z', '2030-01-01T10:45Z')`),
      ).rejects.toMatchObject({ code: "23P01" });
      // Bitisik randevu (10:30-11:00) cakisma sayilmaz
      await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at)
               values (${A.tenant_id}, ${st!.id}, ${c!.id}, ${svc!.id}, '2030-01-01T10:30Z', '2030-01-01T11:00Z')`;
    });
  });

  it("baska salonun berberine randevu yazilamaz (bilesik yabanci anahtar)", async () => {
    const [bStaff] = await asTenant(B.tenant_id, (tx) => tx`select id from staff limit 1`);
    await expect(
      asTenant(A.tenant_id, async (tx) => {
        const [svc] = await tx`select id from services limit 1`;
        const [c] = await tx`select id from customers limit 1`;
        await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at)
                 values (${A.tenant_id}, ${bStaff!.id}, ${c!.id}, ${svc!.id}, '2030-02-01T10:00Z', '2030-02-01T10:30Z')`;
      }),
    ).rejects.toMatchObject({ code: "23503" });
  });
});

describe("rate limit", () => {
  it("limit asilinca false doner", async () => {
    const key = "test:" + suffix;
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await app`select rate_limit_hit(${key}, 3, 60) as ok`)[0]!.ok);
    expect(results).toEqual([true, true, true, false]);
  });
});
