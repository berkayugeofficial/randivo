/**
 * Online randevu: salon bulma, yonetme baglantisi, randevu penceresi. Gercek Postgres, app_user rolu.
 */
import { createHash } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inOnlineWindow } from "../src/lib/availability";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
const slug = "online-" + sfx;
let T: string;

const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${T}, true)`;
    return fn(tx);
  }) as Promise<R>;
const findTenant = async (s: string) => (await app`select * from public_find_tenant(${s})`)[0];

beforeAll(async () => {
  const [r] = await app`select * from register_tenant(${"Online Salon"}, ${slug}, ${`on-${sfx}@test.local`}, ${"Usta"}, ${"x"})`;
  T = r!.tenant_id;
});

afterAll(async () => {
  await app.end();
});

describe("public_find_tenant", () => {
  it("online randevu kapaliyken salonu dondurmez", async () => {
    expect(await findTenant(slug)).toBeUndefined();
  });

  it("acilinca sadece sayfa icin gereken alanlari dondurur", async () => {
    await asTenant((tx) => tx`update tenants set online_booking_enabled = true, online_min_notice_min = 120, online_max_days = 14 where id = ${T}`);
    const t = await findTenant(slug.toUpperCase());
    expect(t).toMatchObject({ id: T, name: "Online Salon", min_notice_min: 120, max_days: 14 });
    expect(Object.keys(t!)).not.toContain("voice_key_hash");
    expect(Object.keys(t!)).not.toContain("outbound_api_key_enc");
  });

  it("baska salonun verisini kiraci baglami olmadan gostermez", async () => {
    expect((await app`select count(*)::int as n from tenants`)[0]!.n).toBe(0);
  });
});

describe("yonetme baglantisi (public_find_booking)", () => {
  it("token ozetiyle randevuyu bulur, yanlis tokenla bulmaz", async () => {
    const hash = createHash("sha256").update("tok-" + sfx).digest("hex");
    const id = await asTenant(async (tx) => {
      const [st] = await tx`select id from staff limit 1`;
      const [svc] = await tx`insert into services (tenant_id, name, duration_min) values (${T}, 'Kesim', 30) returning id`;
      const [c] = await tx`insert into customers (tenant_id, name, phone) values (${T}, 'Online Musteri', '+905550009999') returning id`;
      const [a] = await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, source, manage_token_hash)
        values (${T}, ${st!.id}, ${c!.id}, ${svc!.id}, now() + interval '2 days', now() + interval '2 days 30 minutes', 'web', ${hash}) returning id`;
      return a!.id as string;
    });
    const [found] = await app`select * from public_find_booking(${hash})`;
    expect(found).toMatchObject({ appointment_id: id, tenant_id: T });
    expect((await app`select * from public_find_booking(${"x" + hash.slice(1)})`).length).toBe(0);
  });

  it("ayni token iki randevuda kullanilamaz", async () => {
    const hash = createHash("sha256").update("dup-" + sfx).digest("hex");
    await expect(
      asTenant(async (tx) => {
        const [a] = await tx`select staff_id, customer_id, service_id from appointments limit 1`;
        for (const h of [0, 1]) {
          await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, manage_token_hash)
            values (${T}, ${a!.staff_id}, ${a!.customer_id}, ${a!.service_id}, now() + make_interval(days => ${10 + h}), now() + make_interval(days => ${10 + h}, mins => 30), ${hash})`;
        }
      }),
    ).rejects.toMatchObject({ code: "23505" });
  });
});

describe("inOnlineWindow (saf)", () => {
  const now = new Date("2030-03-10T09:00:00Z");
  const base = { now, minNoticeMin: 60, maxDays: 7, today: "2030-03-10" };
  it("en az bildirim suresinden once olan saati reddeder", () => {
    expect(inOnlineWindow({ ...base, day: "2030-03-10", startsAt: new Date("2030-03-10T09:30:00Z") })).toBe(false);
    expect(inOnlineWindow({ ...base, day: "2030-03-10", startsAt: new Date("2030-03-10T10:00:00Z") })).toBe(true);
  });
  it("izin verilen gun sayisinin otesini reddeder", () => {
    expect(inOnlineWindow({ ...base, day: "2030-03-16", startsAt: new Date("2030-03-16T10:00:00Z") })).toBe(true);
    expect(inOnlineWindow({ ...base, day: "2030-03-17", startsAt: new Date("2030-03-17T10:00:00Z") })).toBe(false);
  });
});
