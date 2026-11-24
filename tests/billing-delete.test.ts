/**
 * Abonelik tarihleri (saf), salon odeme tarihini degistirememe ve askidaki salonun kalici silinmesi (gercek Postgres).
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMonths, billingState } from "../src/lib/billing";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
let T: { tenant_id: string; user_id: string };

beforeAll(async () => {
  [T] = (await app`select * from register_tenant(${"Silinecek " + sfx}, ${"sil-" + sfx}, ${`sil-${sfx}@test.local`}, ${"Ali"}, ${"ozet"})`) as unknown as [typeof T];
});
afterAll(async () => {
  await app.end();
});

const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${T.tenant_id}, true)`;
    return fn(tx);
  }) as Promise<R>;
const code = (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code);

describe("abonelik tarihleri", () => {
  it("ay ekleme ay sonunu korur", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-24", 1)).toBe("2026-12-24");
    expect(addMonths("2026-11-24", 12)).toBe("2027-11-24");
  });
  it("durum: takip yok / yakinda / gecikti", () => {
    expect(billingState(null, "2026-11-24").state).toBe("none");
    expect(billingState("2026-12-24", "2026-11-24").state).toBe("ok");
    expect(billingState("2026-11-28", "2026-11-24")).toEqual({ state: "soon", days: 4 });
    expect(billingState("2026-11-21", "2026-11-24")).toEqual({ state: "overdue", days: 3 });
  });
});

describe("salon ve yonetici yetkileri", () => {
  it("salon kendi odeme tarihini degistiremez; yonetici degistirir", async () => {
    expect(await code(asTenant((tx) => tx`update tenants set paid_until = '2099-01-01' where id = ${T.tenant_id}`))).toBe("42501");
    await app`select platform_set_paid_until(${null}::uuid, ${T.tenant_id}::uuid, ${"2026-12-24"}::date)`;
    const [r] = await asTenant((tx) => tx`select paid_until::text as d from tenants where id = ${T.tenant_id}`);
    expect(r!.d).toBe("2026-12-24");
  });

  it("aktif salon silinemez; yanlis onayla silinemez; askidaki salon dogru onayla tum verisiyle silinir", async () => {
    const del = (confirm: string) => app`select platform_delete_tenant(${null}::uuid, ${T.tenant_id}::uuid, ${confirm}) as r`.then((x) => x[0]!.r);
    expect(await del("sil-" + sfx)).toBe("askida_degil");
    await app`select * from platform_set_tenant_status(${null}::uuid, ${T.tenant_id}::uuid, ${"suspended"}, ${null})`;
    expect(await del("baska-salon")).toBe("onay_hatali");
    expect(await del("  SIL-" + sfx.toUpperCase() + " ")).toBe("ok");
    expect((await asTenant((tx) => tx`select id from tenants where id = ${T.tenant_id}`)).length).toBe(0);
    expect((await asTenant((tx) => tx`select id from users where tenant_id = ${T.tenant_id}`)).length).toBe(0);
  });
});
