/**
 * SMS / WhatsApp hatirlatma: secim kurallari (sms_claim), takili SMS, imzali musteri baglantisi, SMS metni.
 */
import { randomBytes } from "node:crypto";
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signBookingToken, verifyBookingToken, SIGNED_TOKEN_RE } from "../src/lib/booking-link-core";
import { SMS_SINGLE_LIMIT, classifyNetgsmCode, relativeDayText, smsReminderText, toNetgsmNumber } from "../src/lib/sms-text";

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

async function appt(o: {
  startsInH: number; createdAgoH?: number; smsStatus?: string; attempts?: number; nextAt?: Date | "infinity";
  lastAgoMin?: number; wa?: boolean; confirmed?: boolean; optOut?: boolean; phone?: string;
}) {
  return asTenant(async (tx) => {
    const n = seq++;
    const phone = o.phone ?? `+90542${sfx.replace(/\D/g, "").padEnd(3, "3").slice(0, 3)}${String(n).padStart(4, "0")}`;
    const [c] = await tx`insert into customers (tenant_id, name, phone, reminder_opt_out) values (${T}, ${"Musteri " + n}, ${phone}, ${o.optOut ?? false}) returning id`;
    const [st] = await tx`insert into staff (tenant_id, name) values (${T}, ${"S" + n}) returning id`;
    const start = inH(o.startsInH);
    const [a] = await tx`
      insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, created_at,
        sms_status, sms_attempts, sms_next_at, sms_last_at, wa_reminded_at, confirmed_at)
      values (${T}, ${st!.id}, ${c!.id}, ${serviceId}, ${start}, ${new Date(start.getTime() + 30 * 60_000)}, ${inH(-(o.createdAgoH ?? 72))},
        ${o.smsStatus ?? null}, ${o.attempts ?? 0}, ${o.nextAt === "infinity" ? "infinity" : (o.nextAt ?? null)},
        ${o.lastAgoMin !== undefined ? new Date(Date.now() - o.lastAgoMin * 60_000) : null},
        ${o.wa ? new Date() : null}, ${o.confirmed ? new Date() : null})
      returning id`;
    return a!.id as string;
  });
}
const claimIds = async () => (await app`select appointment_id from sms_claim(200)`).map((r) => r.appointment_id as string);
const smsRow = async (id: string) => (await asTenant((tx) => tx`select sms_status, sms_attempts, sms_next_at from appointments where id = ${id}`))[0]!;

beforeAll(async () => {
  const [r] = await app`select * from register_tenant(${"SMS Test"}, ${"sms-" + sfx}, ${`sms-${sfx}@test.local`}, ${"Usta"}, ${"x"})`;
  T = r!.tenant_id;
  await asTenant(async (tx) => {
    await tx`update tenants set sms_reminder_enabled = true, reminder_hours_before = 24, reminder_window_start_min = 0,
             reminder_window_end_min = 1440 where id = ${T}`;
    serviceId = (await tx`insert into services (tenant_id, name, duration_min) values (${T}, 'Kesim', 30) returning id`)[0]!.id;
  });
});

afterAll(async () => {
  await app.end();
});

describe("sms_claim", () => {
  it("zamani gelen randevuyu bir kez secer", async () => {
    const id = await appt({ startsInH: 10 });
    expect(await claimIds()).toContain(id);
    expect(await claimIds()).not.toContain(id);
    expect(await smsRow(id)).toMatchObject({ sms_status: "sending", sms_attempts: 1 });
  });

  it("WhatsApp'la hatirlatilmis, onaylanmis, aranmak istemeyen, yeni alinmis ve uzak randevuyu secmez", async () => {
    const ids = [
      await appt({ startsInH: 10, wa: true }),
      await appt({ startsInH: 10, confirmed: true }),
      await appt({ startsInH: 10, optOut: true }),
      await appt({ startsInH: 10, createdAgoH: 2 }),
      await appt({ startsInH: 30 }),
      await appt({ startsInH: 0.25 }),
    ];
    const claimed = await claimIds();
    for (const id of ids) expect(claimed).not.toContain(id);
  });

  it("gecici hatadan sonra zamani gelince tekrar dener; kalici hata ve 4 denemeden sonra denemez", async () => {
    const retry = await appt({ startsInH: 9, smsStatus: "failed", attempts: 1, nextAt: inH(-0.1) });
    const later = await appt({ startsInH: 9, smsStatus: "failed", attempts: 1, nextAt: inH(0.2) });
    const permanent = await appt({ startsInH: 9, smsStatus: "failed", attempts: 1, nextAt: "infinity" });
    const exhausted = await appt({ startsInH: 9, smsStatus: "failed", attempts: 4, nextAt: inH(-1) });
    const sent = await appt({ startsInH: 9, smsStatus: "sent", attempts: 1 });
    const claimed = await claimIds();
    expect(claimed).toContain(retry);
    for (const id of [later, permanent, exhausted, sent]) expect(claimed).not.toContain(id);
  });

  it("salon SMS'i kapattiysa veya aylik sinir dolduysa gondermez", async () => {
    const id = await appt({ startsInH: 8 });
    await asTenant((tx) => tx`update tenants set sms_reminder_enabled = false where id = ${T}`);
    expect(await claimIds()).not.toContain(id);
    await asTenant((tx) => tx`update tenants set sms_reminder_enabled = true, sms_monthly_limit = 0 where id = ${T}`);
    expect(await claimIds()).not.toContain(id);
    await asTenant((tx) => tx`update tenants set sms_monthly_limit = 300 where id = ${T}`);
    expect(await claimIds()).toContain(id);
  });
});

describe("sms_sweep_stuck", () => {
  it("15 dk'dan uzun 'sending' kalan SMS'i bir daha gondermemek uzere kapatir", async () => {
    const stuck = await appt({ startsInH: 7, smsStatus: "sending", attempts: 1, lastAgoMin: 20 });
    const fresh = await appt({ startsInH: 7, smsStatus: "sending", attempts: 1, lastAgoMin: 2 });
    await app`select sms_sweep_stuck()`;
    expect((await smsRow(stuck)).sms_status).toBe("failed");
    expect(await claimIds()).not.toContain(stuck);
    expect((await smsRow(fresh)).sms_status).toBe("sending");
  });
});

describe("public_find_appointment", () => {
  it("randevu kimliginden salonu bulur, sadece kimlik dondurur", async () => {
    const id = await appt({ startsInH: 40 });
    const [r] = await app`select * from public_find_appointment(${id}::uuid)`;
    expect(r).toEqual({ appointment_id: id, tenant_id: T });
  });
});

describe("imzali musteri baglantisi (saf)", () => {
  const secret = randomBytes(32);
  const id = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b";

  it("ayni randevu icin her zaman ayni, 38 karakterlik token uretir ve geri cozer", () => {
    const t = signBookingToken(id, secret);
    expect(t).toMatch(SIGNED_TOKEN_RE);
    expect(signBookingToken(id, secret)).toBe(t);
    expect(verifyBookingToken(t, secret)).toBe(id);
  });

  it("degistirilmis token ya da baska anahtarla imzalanmis token reddedilir", () => {
    const t = signBookingToken(id, secret);
    const tampered = (t[0] === "A" ? "B" : "A") + t.slice(1);
    expect(verifyBookingToken(tampered, secret)).toBeNull();
    expect(verifyBookingToken(t, randomBytes(32))).toBeNull();
    expect(verifyBookingToken("kisa", secret)).toBeNull();
  });
});

describe("SMS metni ve Netgsm (saf)", () => {
  const link = "https://randevu.ornek.com/r/" + "x".repeat(38);

  it("tek SMS'e sigar; uzun salon adi kisaltilir", () => {
    const short = smsReminderText({ name: "Ahmet Yılmaz", salon: "Usta Kuaför", dayText: "yarın", time: "14:30", link });
    expect(short).toContain("Ahmet, yarın 14:30 Usta Kuaför randevunuz var");
    expect(short).toContain(link);
    expect(short.length).toBeLessThanOrEqual(SMS_SINGLE_LIMIT);
    const long = smsReminderText({ name: "Ahmet", salon: "Çok Uzun İsimli Erkek Kuaförü ve Güzellik Salonu", dayText: "25 Kasım Çarşamba", time: "09:00", link });
    expect(long.length).toBeLessThanOrEqual(SMS_SINGLE_LIMIT);
    expect(long).toContain(link);
  });

  it("sigmazsa once tarihi kisaltir, salon adini kelime ortasindan kesmez; hic sigmazsa tam ad ile 2 SMS", () => {
    const shorter = smsReminderText({ name: "Ali", salon: "Usta Kuaför", dayText: "26 Kasım Perşembe", dayShort: "26 Kasım", time: "15:00",
      link: "https://randevu.ornek.com/r/" + "x".repeat(70) });
    expect(shorter).toContain("26 Kasım 15:00 Usta Kuaför");
    const longLink = "https://cut-increased-entries-montgomery.trycloudflare.com/r/" + "x".repeat(38);
    const twoSms = smsReminderText({ name: "Ahmet", salon: "Demo Kuafor", dayText: "bugün", time: "17:00", link: longLink });
    expect(twoSms).toContain("Demo"); // kelime sinirinda kisaltir ya da tam birakir
    expect(twoSms).not.toMatch(/Demo Ku[a-z]? randevunuz/); // "Demo Kua" gibi yarim kelime yok
  });

  it("gun metni gonderim gunune gore: bugun / yarin / tarih", () => {
    const base = { today: "2030-03-10", tomorrow: "2030-03-11", long: "12 Mart Salı" };
    expect(relativeDayText({ ...base, day: "2030-03-10" })).toBe("bugün"); // or. 2 saat once gonderim
    expect(relativeDayText({ ...base, day: "2030-03-11" })).toBe("yarın"); // or. 24 saat once
    expect(relativeDayText({ ...base, day: "2030-03-12" })).toBe("12 Mart Salı"); // or. 48 saat once
    const text = smsReminderText({ name: "Ali", salon: "Usta", dayText: "bugün", time: "14:30", link });
    expect(text.startsWith("Ali, bugün 14:30 Usta randevunuz var.")).toBe(true);
  });

  it("sadece Turkiye cep numaralarini Netgsm bicimine cevirir", () => {
    expect(toNetgsmNumber("+905321234567")).toBe("5321234567");
    expect(toNetgsmNumber("+902121234567")).toBeNull();
    expect(toNetgsmNumber("+4915112345678")).toBeNull();
  });

  it("Netgsm kodlarini siniflandirir", () => {
    expect(classifyNetgsmCode("00")).toBe("ok");
    expect(classifyNetgsmCode("80")).toBe("transient");
    expect(classifyNetgsmCode("30")).toBe("permanent");
    expect(classifyNetgsmCode("40")).toBe("permanent");
  });
});
