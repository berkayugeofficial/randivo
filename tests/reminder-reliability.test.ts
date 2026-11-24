/**
 * Hatirlatma guvenilirligi: yeniden deneme zamanlamasi, takili aramalar, ulasilamayan bildirimi, zamanlayici kalp atisi.
 * Gercek Postgres, app_user rolu.
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CallStartError, classifyFetchError, isTransientStatus, statusFromEndedReason, transientBackoffMin,
} from "../src/lib/reminder-retry";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
let T: string;
let serviceId: string;
let seq = 0;

const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${T}, true)`;
    return fn(tx);
  }) as Promise<R>;

const inH = (h: number) => new Date(Date.now() + h * 3600_000);
const agoMin = (m: number) => new Date(Date.now() - m * 60_000);

async function appt(o: {
  startsInH: number; status?: string | null; attempts?: number; errors?: number; lastAgoMin?: number;
  nextAt?: Date | "infinity" | null; alerted?: boolean;
}) {
  return asTenant(async (tx) => {
    const n = seq++;
    const phone = `+90543${sfx.replace(/\D/g, "").padEnd(3, "7").slice(0, 3)}${String(n).padStart(4, "0")}`;
    const [c] = await tx`insert into customers (tenant_id, name, phone) values (${T}, ${"Ali Veli " + n}, ${phone}) returning id`;
    const [st] = await tx`insert into staff (tenant_id, name) values (${T}, ${"R" + n}) returning id`;
    const start = inH(o.startsInH);
    const [a] = await tx`
      insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, created_at,
        reminder_status, reminder_attempts, reminder_errors, reminder_last_at, reminder_next_at, reminder_alerted_at)
      values (${T}, ${st!.id}, ${c!.id}, ${serviceId}, ${start}, ${new Date(start.getTime() + 30 * 60_000)}, ${inH(-72)},
        ${o.status ?? null}, ${o.attempts ?? 0}, ${o.errors ?? 0},
        ${o.lastAgoMin !== undefined ? agoMin(o.lastAgoMin) : null},
        ${o.nextAt === "infinity" ? "infinity" : (o.nextAt ?? null)},
        ${o.alerted ? new Date() : null})
      returning id`;
    return a!.id as string;
  });
}

const row = async (id: string) =>
  (await asTenant((tx) => tx`select reminder_status, reminder_attempts, reminder_errors, reminder_next_at, reminder_alerted_at from appointments where id = ${id}`))[0]!;

const claimIds = async () => (await app`select appointment_id from reminder_claim(100)`).map((r) => r.appointment_id as string);
const takeUnreachable = async () => (await app`select * from reminder_take_unreachable(100)`).map((r) => r.appointment_id as string);

beforeAll(async () => {
  const [r] = await app`select * from register_tenant(${"Guvenilirlik"}, ${"rel-" + sfx}, ${`rel-${sfx}@test.local`}, ${"Usta"}, ${"x"})`;
  T = r!.tenant_id;
  await asTenant(async (tx) => {
    await tx`update tenants set reminder_enabled = true, reminder_hours_before = 24, reminder_window_start_min = 0,
             reminder_window_end_min = 1440, outbound_api_key_enc = 'v1.x.y.z', outbound_assistant_id = 'asst', outbound_phone_number_id = 'pn'
             where id = ${T}`;
    serviceId = (await tx`insert into services (tenant_id, name, duration_min) values (${T}, 'Kesim', 30) returning id`)[0]!.id;
  });
});

afterAll(async () => {
  await app.end();
});

describe("yeniden deneme zamanlamasi (reminder_next_at)", () => {
  it("gecici hatadan sonra zamani gelince tekrar dener, gelmeden denemez", async () => {
    const ready = await appt({ startsInH: 10, status: "failed", attempts: 0, errors: 1, lastAgoMin: 6, nextAt: agoMin(1) });
    const wait = await appt({ startsInH: 10, status: "failed", attempts: 0, errors: 1, lastAgoMin: 1, nextAt: inH(0.1) });
    const ids = await claimIds();
    expect(ids).toContain(ready);
    expect(ids).not.toContain(wait);
    // Secildiginde bir sonraki deneme zamani sifirlanir, gecici hata sayisi korunur (backoff icin)
    expect(await row(ready)).toMatchObject({ reminder_status: "calling", reminder_attempts: 1, reminder_errors: 1, reminder_next_at: null });
  });

  it("kalici hata (infinity) ve 5 gecici hatadan sonra bir daha denemez", async () => {
    const permanent = await appt({ startsInH: 10, status: "failed", attempts: 1, lastAgoMin: 120, nextAt: "infinity" });
    const tooMany = await appt({ startsInH: 10, status: "failed", attempts: 0, errors: 5, lastAgoMin: 120, nextAt: agoMin(60) });
    const ids = await claimIds();
    expect(ids).not.toContain(permanent);
    expect(ids).not.toContain(tooMany);
  });

  it("eski kayitlar (next_at bos) eskisi gibi 45 dk kuralina uyar", async () => {
    const old = await appt({ startsInH: 9, status: "no_answer", attempts: 1, lastAgoMin: 50 });
    expect(await claimIds()).toContain(old);
  });
});

describe("takili aramalar (reminder_sweep_stuck)", () => {
  it("raporu 30 dk gelmeyen aramayi ulasilamadi sayar, yeni aramayi ellemez", async () => {
    const stuck = await appt({ startsInH: 8, status: "calling", attempts: 1, lastAgoMin: 40 });
    const live = await appt({ startsInH: 8, status: "calling", attempts: 1, lastAgoMin: 5 });
    const [{ n }] = (await app`select reminder_sweep_stuck() as n`) as unknown as [{ n: number }];
    expect(n).toBeGreaterThanOrEqual(1);
    expect((await row(stuck)).reminder_status).toBe("no_answer");
    expect((await row(stuck)).reminder_next_at).not.toBeNull();
    expect((await row(live)).reminder_status).toBe("calling");
  });

  it("son denemede takili kalan arama da sonuclanir ve berbere bildirilir", async () => {
    const lastTry = await appt({ startsInH: 8, status: "calling", attempts: 2, lastAgoMin: 40 });
    await app`select reminder_sweep_stuck()`;
    expect((await row(lastTry)).reminder_status).toBe("no_answer");
    expect(await claimIds()).not.toContain(lastTry);
    expect(await takeUnreachable()).toContain(lastTry);
  });
});

describe("ulasilamayan musteri bildirimi (reminder_take_unreachable)", () => {
  it("deneme hakki bitenleri bir kez dondurur", async () => {
    const done = await appt({ startsInH: 6, status: "no_answer", attempts: 2, lastAgoMin: 100 });
    const first = await takeUnreachable();
    expect(first).toContain(done);
    expect((await row(done)).reminder_alerted_at).not.toBeNull();
    expect(await takeUnreachable()).not.toContain(done);
  });

  it("randevudan once tekrar denenemeyecekse simdiden bildirir", async () => {
    const late = await appt({ startsInH: 0.9, status: "no_answer", attempts: 1, lastAgoMin: 10, nextAt: inH(0.75) });
    expect(await takeUnreachable()).toContain(late);
  });

  it("hala tekrar denenecek, ulasilmis, gecmis ya da iptal randevuyu bildirmez", async () => {
    const pending = await appt({ startsInH: 10, status: "no_answer", attempts: 1, lastAgoMin: 10, nextAt: inH(0.6) });
    const reached = await appt({ startsInH: 10, status: "reached", attempts: 1, lastAgoMin: 10 });
    const past = await appt({ startsInH: -2, status: "no_answer", attempts: 2, lastAgoMin: 300 });
    const cancelled = await appt({ startsInH: 10, status: "no_answer", attempts: 2, lastAgoMin: 100 });
    await asTenant((tx) => tx`update appointments set status = 'cancelled' where id = ${cancelled}`);
    const ids = await takeUnreachable();
    for (const id of [pending, reached, past, cancelled]) expect(ids).not.toContain(id);
  });

  it("bildirim sadece gereken alanlari dondurur (telefon yok)", async () => {
    const cols = Object.keys((await app`select * from reminder_take_unreachable(0)`).columns ?? {});
    expect(cols).not.toContain("customer_phone");
  });
});

describe("zamanlayici kalp atisi", () => {
  it("basarili ve hatali calismayi kaydeder; tabloya dogrudan erisilemez", async () => {
    const name = "test-" + sfx;
    await app`select job_heartbeat_record(${name}, true, '{"claimed":1}'::jsonb, null)`;
    const [ok] = await app`select * from job_heartbeat_get(${name})`;
    expect(ok!.last_ok_at).not.toBeNull();
    expect(ok!.last_error).toBeNull();
    await app`select job_heartbeat_record(${name}, false, '{}'::jsonb, 'patladi')`;
    const [bad] = await app`select * from job_heartbeat_get(${name})`;
    expect(bad!.last_error).toBe("patladi");
    expect(bad!.last_ok_at).toEqual(ok!.last_ok_at); // son basarili zaman korunur
    await expect(app`select * from job_heartbeats`).rejects.toThrow(/permission denied/);
  });

  it("hic calismamis gorev icin bos satir doner", async () => {
    const [r] = await app`select * from job_heartbeat_get(${"yok-" + sfx})`;
    expect(r!.last_run_at).toBeNull();
    expect(typeof r!.reminder_tenants).toBe("number");
  });
});

describe("hata siniflandirma (saf)", () => {
  it("HTTP durumuna gore gecici/kalici ayirir", () => {
    for (const s of [408, 429, 500, 502, 503]) expect(isTransientStatus(s)).toBe(true);
    for (const s of [400, 401, 403, 404, 422]) expect(isTransientStatus(s)).toBe(false);
  });

  it("ag hatasi ve zaman asimi gecicidir", () => {
    expect(classifyFetchError(new TypeError("fetch failed")).transient).toBe(true);
    expect(classifyFetchError(Object.assign(new Error("x"), { name: "TimeoutError" })).transient).toBe(true);
    expect(classifyFetchError(new Error("beklenmeyen")).transient).toBe(false);
    const own = new CallStartError("kalici", false);
    expect(classifyFetchError(own)).toBe(own);
  });

  it("bekleme suresi artar ve 60 dk ile sinirlidir", () => {
    expect([1, 2, 3, 4, 5, 9].map(transientBackoffMin)).toEqual([5, 10, 20, 40, 60, 60]);
  });

  it("arama sonu nedenini durum olarak yorumlar", () => {
    expect(statusFromEndedReason("customer-did-not-answer")).toBe("no_answer");
    expect(statusFromEndedReason("customer-busy")).toBe("no_answer");
    expect(statusFromEndedReason("twilio-failed-to-connect-call")).toBe("failed");
    expect(statusFromEndedReason("customer-ended-call")).toBe("reached");
  });
});
