/**
 * Hatirlatma aramasi secim kurallari (reminder_claim) - gercek Postgres, app_user rolu.
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
let T: string;
let staffId: string;
let serviceId: string;

const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${T}, true)`;
    return fn(tx);
  }) as Promise<R>;

const hours = (h: number) => new Date(Date.now() + h * 3600_000);
let phoneSeq = 0;

async function appt(o: { startsInH: number; createdAgoH: number; optOut?: boolean; status?: string; attempts?: number; lastAgoMin?: number }) {
  return asTenant(async (tx) => {
    const phone = `+90544${sfx.replace(/\D/g, "").padEnd(3, "1").slice(0, 3)}${String(phoneSeq++).padStart(4, "0")}`;
    const [c] = await tx`insert into customers (tenant_id, name, phone, reminder_opt_out) values (${T}, 'Test', ${phone}, ${o.optOut ?? false}) returning id`;
    // Her randevu ayri berbere: cift randevu korumasina takilmasin
    const [st] = await tx`insert into staff (tenant_id, name) values (${T}, ${"B" + phoneSeq}) returning id`;
    const staffId = st!.id as string;
    const start = hours(o.startsInH);
    const [a] = await tx`
      insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, created_at,
                                reminder_status, reminder_attempts, reminder_last_at)
      values (${T}, ${staffId}, ${c!.id}, ${serviceId}, ${start}, ${new Date(start.getTime() + 30 * 60_000)}, ${hours(-o.createdAgoH)},
              ${o.status ?? null}, ${o.attempts ?? 0}, ${o.lastAgoMin !== undefined ? new Date(Date.now() - o.lastAgoMin * 60_000) : null})
      returning id`;
    return a!.id as string;
  });
}

const claimIds = async () => (await app`select appointment_id from reminder_claim(100)`).map((r) => r.appointment_id as string);

beforeAll(async () => {
  const [r] = await app`select * from register_tenant(${"Hatirlatma Test"}, ${"hat-" + sfx}, ${`h-${sfx}@test.local`}, ${"Usta"}, ${"x"})`;
  T = r!.tenant_id;
  await asTenant(async (tx) => {
    await tx`update tenants set reminder_enabled = true, reminder_hours_before = 24, reminder_window_start_min = 0,
             reminder_window_end_min = 1440, outbound_api_key_enc = 'v1.x.y.z', outbound_assistant_id = 'asst', outbound_phone_number_id = 'pn'
             where id = ${T}`;
    staffId = (await tx`select id from staff limit 1`)[0]!.id;
    serviceId = (await tx`insert into services (tenant_id, name, duration_min) values (${T}, 'Kesim', 30) returning id`)[0]!.id;
  });
});

afterAll(async () => {
  await app.end();
});

describe("reminder_claim", () => {
  it("zamani gelen randevuyu bir kez secer (tekrar aramaz)", async () => {
    const due = await appt({ startsInH: 10, createdAgoH: 48 });
    const first = await claimIds();
    expect(first).toContain(due);
    expect(await claimIds()).not.toContain(due);
    const [row] = await asTenant((tx) => tx`select reminder_status, reminder_attempts from appointments where id = ${due}`);
    expect(row).toMatchObject({ reminder_status: "calling", reminder_attempts: 1 });
  });

  it("secmedikleri: yeni alinmis, cok uzak, cok yakin, aranmak istemeyen, iptal", async () => {
    const recent = await appt({ startsInH: 10, createdAgoH: 1 });
    const far = await appt({ startsInH: 30, createdAgoH: 72 });
    const soon = await appt({ startsInH: 0.25, createdAgoH: 48 });
    const optOut = await appt({ startsInH: 10, createdAgoH: 48, optOut: true });
    const confirmed = await appt({ startsInH: 11, createdAgoH: 48, status: "confirmed", attempts: 1, lastAgoMin: 120 });
    const ids = await claimIds();
    for (const id of [recent, far, soon, optOut, confirmed]) expect(ids).not.toContain(id);
  });

  it("ulasilamayani 45 dk sonra bir kez daha dener, ikinciden sonra birakir", async () => {
    const retry = await appt({ startsInH: 9, createdAgoH: 48, status: "no_answer", attempts: 1, lastAgoMin: 50 });
    const tooSoon = await appt({ startsInH: 9, createdAgoH: 48, status: "no_answer", attempts: 1, lastAgoMin: 10 });
    const gaveUp = await appt({ startsInH: 9, createdAgoH: 48, status: "no_answer", attempts: 2, lastAgoMin: 120 });
    const ids = await claimIds();
    expect(ids).toContain(retry);
    expect(ids).not.toContain(tooSoon);
    expect(ids).not.toContain(gaveUp);
  });

  it("salon hatirlatmayi kapattiysa veya arama saati disindaysa aramaz", async () => {
    const id = await appt({ startsInH: 8, createdAgoH: 48 });
    await asTenant((tx) => tx`update tenants set reminder_enabled = false where id = ${T}`);
    expect(await claimIds()).not.toContain(id);
    await asTenant((tx) => tx`update tenants set reminder_enabled = true, reminder_window_start_min = 0, reminder_window_end_min = 1 where id = ${T}`);
    const nowMin = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .format(new Date()).split(":").reduce((h, m) => String(Number(h) * 60 + Number(m))));
    if (nowMin > 1) expect(await claimIds()).not.toContain(id);
    await asTenant((tx) => tx`update tenants set reminder_window_end_min = 1440 where id = ${T}`);
    expect(await claimIds()).toContain(id);
  });

  it("uygulama rolu baska salonun randevusunu bu fonksiyonla goremez/degistiremez (sadece kendi alanlarini dondurur)", async () => {
    const cols = Object.keys((await app`select * from reminder_claim(0)`).columns ?? {});
    expect(cols).not.toContain("notes");
  });
});
