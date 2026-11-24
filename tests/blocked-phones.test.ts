/**
 * Engelli numaralar: salonlar arasi izolasyon (RLS) ve numara bicimi. Gercek Postgres, app_user rolu.
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
let A: string;
let B: string;

const asTenant = <R>(t: string, fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${t}, true)`;
    return fn(tx);
  }) as Promise<R>;

beforeAll(async () => {
  const reg = async (n: string) =>
    (await app`select * from register_tenant(${"Engel " + n}, ${`engel-${n}-${sfx}`}, ${`engel-${n}-${sfx}@test.local`}, ${"Usta"}, ${"x"})`)[0]!.tenant_id as string;
  A = await reg("a");
  B = await reg("b");
});

afterAll(async () => {
  await app.end();
});

describe("blocked_phones", () => {
  it("salon kendi listesine numara ekler ve gorur", async () => {
    await asTenant(A, (tx) => tx`insert into blocked_phones (tenant_id, phone, note) values (${A}, '+905551112233', 'gelmedi')`);
    const rows = await asTenant(A, (tx) => tx`select phone, note from blocked_phones`);
    expect(rows).toEqual([{ phone: "+905551112233", note: "gelmedi" }]);
  });

  it("baska salon bu engeli goremez ve silemez", async () => {
    expect((await asTenant(B, (tx) => tx`select * from blocked_phones`)).length).toBe(0);
    await asTenant(B, (tx) => tx`delete from blocked_phones where phone = '+905551112233'`);
    expect((await asTenant(A, (tx) => tx`select * from blocked_phones`)).length).toBe(1);
  });

  it("baska salon adina kayit eklenemez", async () => {
    await expect(asTenant(B, (tx) => tx`insert into blocked_phones (tenant_id, phone) values (${A}, '+905550000001')`)).rejects.toThrow();
  });

  it("kiraci baglami olmadan hicbir sey gorunmez", async () => {
    expect((await app`select count(*)::int as n from blocked_phones`)[0]!.n).toBe(0);
  });

  it("gecersiz numara bicimi reddedilir", async () => {
    await expect(asTenant(A, (tx) => tx`insert into blocked_phones (tenant_id, phone) values (${A}, '0555 111 22 33')`)).rejects.toMatchObject({ code: "23514" });
  });
});
