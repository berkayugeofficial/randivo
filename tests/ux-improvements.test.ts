/**
 * Kullanici deneyimi iyilestirmeleri: salon adresi, tek durum etiketi, saat degistirme (cakisma garantisi).
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { displayStatus, outcomeButtons } from "../src/lib/appointment-status";
import { directionsUrl, openingHours } from "../src/lib/salon-info";

config({ path: ".env.local", quiet: true });
const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
const slug = "ux-" + sfx;
let T: string;

const asTenant = <R>(fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${T}, true)`;
    return fn(tx);
  }) as Promise<R>;

beforeAll(async () => {
  const [r] = await app`select * from register_tenant(${"UX Salon"}, ${slug}, ${`ux-${sfx}@test.local`}, ${"Usta"}, ${"x"})`;
  T = r!.tenant_id;
});

afterAll(async () => {
  await app.end();
});

describe("salon adresi", () => {
  it("online sayfa icin adres ve harita baglantisini dondurur", async () => {
    await asTenant((tx) => tx`update tenants set online_booking_enabled = true, address = 'Moda Cad. 5, Kadıköy',
      maps_url = 'https://maps.app.goo.gl/abc' where id = ${T}`);
    const [t] = await app`select * from public_find_tenant(${slug})`;
    expect(t).toMatchObject({ address: "Moda Cad. 5, Kadıköy", maps_url: "https://maps.app.goo.gl/abc" });
  });

  it("https olmayan harita baglantisini kabul etmez", async () => {
    await expect(asTenant((tx) => tx`update tenants set maps_url = 'javascript:alert(1)' where id = ${T}`)).rejects.toThrow();
    await expect(asTenant((tx) => tx`update tenants set maps_url = 'http://x.com' where id = ${T}`)).rejects.toThrow();
  });

  it("yol tarifi: ozel baglanti once, yoksa adresten arama, ikisi de yoksa yok", () => {
    expect(directionsUrl("Moda Cad. 5", "https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(directionsUrl("Moda Cad. 5, Kadıköy", null)).toBe(
      "https://www.google.com/maps/search/?api=1&query=Moda%20Cad.%205%2C%20Kad%C4%B1k%C3%B6y",
    );
    expect(directionsUrl(null, "javascript:x")).toBeNull();
    expect(directionsUrl("  ", null)).toBeNull();
  });

  it("calisma saatleri: berberlerin en erken/en gec saati, ayni saatteki gunler birlesir", () => {
    const rows = [1, 2, 3, 4, 5].flatMap((wd) => [
      { weekday: wd, startMin: 540, endMin: 1140 },
      { weekday: wd, startMin: 600, endMin: 1200 },
    ]);
    rows.push({ weekday: 6, startMin: 600, endMin: 1080 });
    expect(openingHours(rows)).toEqual([
      { days: "Pzt–Cum", hours: "09:00–20:00" },
      { days: "Cmt", hours: "10:00–18:00" },
      { days: "Paz", hours: null },
    ]);
  });
});

describe("takvim durum etiketi", () => {
  const now = new Date("2030-01-10T10:00:00Z");
  const base = { status: "booked" as const, startsAt: new Date("2030-01-11T10:00:00Z"), confirmedAt: null, reminderStatus: null, smsStatus: null, waRemindedAt: null };

  it("tek ve en onemli durum gosterilir", () => {
    expect(displayStatus(base, now).label).toBe("Bekliyor");
    expect(displayStatus({ ...base, smsStatus: "sent" }, now).label).toBe("SMS gitti");
    expect(displayStatus({ ...base, smsStatus: "sent", confirmedAt: now }, now).label).toBe("Geleceğim dedi");
    expect(displayStatus({ ...base, waRemindedAt: now }, now).label).toBe("WhatsApp gitti");
    expect(displayStatus({ ...base, smsStatus: "failed" }, now)).toEqual({ label: "SMS gitmedi", tone: "warn" });
    expect(displayStatus({ ...base, reminderStatus: "no_answer" }, now).label).toBe("Ulaşılamadı");
    expect(displayStatus({ ...base, startsAt: new Date("2030-01-10T09:30:00Z") }, now).label).toBe("Saati geldi");
    expect(displayStatus({ ...base, status: "completed", confirmedAt: now }, now).label).toBe("Tamamlandı");
  });

  it("Tamamlandi 30 dk once, Gelmedi ancak saat gelince gorunur", () => {
    const at = (min: number) => new Date(now.getTime() + min * 60_000);
    expect(outcomeButtons(at(24 * 60), now)).toEqual({ complete: false, noShow: false });
    expect(outcomeButtons(at(20), now)).toEqual({ complete: true, noShow: false });
    expect(outcomeButtons(at(-5), now)).toEqual({ complete: true, noShow: true });
  });
});

describe("saat degistirme (veritabani cakisma garantisi)", () => {
  it("randevu kendi suresi icinde kayabilir, baska randevunun ustune tasinamaz", async () => {
    const ids = await asTenant(async (tx) => {
      const [st] = await tx`select id from staff limit 1`;
      const [svc] = await tx`insert into services (tenant_id, name, duration_min) values (${T}, 'Kesim', 30) returning id`;
      const [c] = await tx`insert into customers (tenant_id, name, phone) values (${T}, 'Tasima', '+905550001111') returning id`;
      const ins = (h: number) => tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at)
        values (${T}, ${st!.id}, ${c!.id}, ${svc!.id}, now() + make_interval(hours => ${h}), now() + make_interval(hours => ${h}, mins => 30))
        returning id`;
      const [a] = await ins(48);
      const [b] = await ins(50);
      return { a: a!.id as string, b: b!.id as string };
    });
    // 15 dk ileri: kendi eski saatiyle cakisir ama bu ayni satir, izin verilir
    await asTenant((tx) => tx`update appointments set starts_at = starts_at + interval '15 minutes', ends_at = ends_at + interval '15 minutes' where id = ${ids.a}`);
    // b'nin ustune: reddedilir (exclusion constraint)
    await expect(asTenant((tx) => tx`update appointments set starts_at = (select starts_at from appointments where id = ${ids.b}),
      ends_at = (select ends_at from appointments where id = ${ids.b}) where id = ${ids.a}`)).rejects.toMatchObject({ code: "23P01" });
  });
});
