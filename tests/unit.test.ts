import { describe, expect, it } from "vitest";
import { computeSlots } from "@/lib/availability";
import { normalizePhone, maskPhone } from "@/lib/phone";
import { addDays, formatTime, isValidDay, localDay, weekdayOf, zonedToUtc } from "@/lib/time";

const TZ = "Europe/Istanbul";

describe("time", () => {
  it("Istanbul yerel saatini UTC'ye cevirir (+03:00)", () => {
    expect(zonedToUtc("2026-11-25", 9 * 60, TZ).toISOString()).toBe("2026-11-25T06:00:00.000Z");
    expect(formatTime(zonedToUtc("2026-11-25", 14 * 60 + 30, TZ), TZ)).toBe("14:30");
  });
  it("yaz saati olan bolgede dogru calisir", () => {
    expect(zonedToUtc("2026-07-01", 9 * 60, "Europe/Berlin").toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(zonedToUtc("2026-01-01", 9 * 60, "Europe/Berlin").toISOString()).toBe("2026-01-01T08:00:00.000Z");
  });
  it("gun yardimcilari", () => {
    expect(weekdayOf("2026-11-24")).toBe(2); // Sali
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isValidDay("2026-02-30")).toBe(false);
    expect(isValidDay("2026-02-28")).toBe(true);
    expect(localDay(new Date("2026-11-24T22:30:00Z"), TZ)).toBe("2026-11-25");
  });
});

describe("phone", () => {
  it.each([
    ["0532 123 45 67", "+905321234567"],
    ["(532) 123 45 67", "+905321234567"],
    ["5321234567", "+905321234567"],
    ["+90 (532) 123-45-67", "+905321234567"],
    ["905321234567", "+905321234567"],
    ["0090 532 123 45 67", "+905321234567"],
  ])("%s -> %s", (input, out) => expect(normalizePhone(input)).toBe(out));
  it("gecersizleri reddeder", () => {
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("05321234")).toBeNull();
  });
  it("maskeler", () => expect(maskPhone("+905321234567")).toBe("+90532*****67"));
});

describe("computeSlots", () => {
  const day = "2026-11-25";
  const base = {
    day, tz: TZ, stepMin: 30, durationMin: 30, now: new Date("2026-11-24T00:00:00Z"),
    staffIds: ["a", "b"],
    hours: [
      { staffId: "a", startMin: 9 * 60, endMin: 11 * 60 },
      { staffId: "b", startMin: 10 * 60, endMin: 11 * 60 },
    ],
    busy: [],
  };
  const hm = (s: { startsAt: Date }) => formatTime(s.startsAt, TZ);

  it("calisma saatleri icinde slot uretir", () => {
    const s = computeSlots(base);
    expect(s.filter((x) => x.staffId === "a").map(hm)).toEqual(["09:00", "09:30", "10:00", "10:30"]);
    expect(s.filter((x) => x.staffId === "b").map(hm)).toEqual(["10:00", "10:30"]);
  });
  it("dolu randevulari ve kapali zamanlari cikarir", () => {
    const s = computeSlots({
      ...base,
      busy: [
        { staffId: "a", start: zonedToUtc(day, 9 * 60 + 15, TZ), end: zonedToUtc(day, 9 * 60 + 45, TZ) },
        { staffId: null, start: zonedToUtc(day, 10 * 60 + 30, TZ), end: zonedToUtc(day, 11 * 60, TZ) },
      ],
    });
    expect(s.filter((x) => x.staffId === "a").map(hm)).toEqual(["10:00"]);
    expect(s.filter((x) => x.staffId === "b").map(hm)).toEqual(["10:00"]);
  });
  it("hizmet suresi bitise sigmiyorsa slot vermez", () => {
    const s = computeSlots({ ...base, durationMin: 90 });
    expect(s.map((x) => `${x.staffId}${hm(x)}`)).toEqual(["a09:00", "a09:30"]);
  });
  it("gecmis saatleri vermez", () => {
    const s = computeSlots({ ...base, now: zonedToUtc(day, 10 * 60, TZ) });
    expect(s.map(hm)).toEqual(["10:30", "10:30"]);
  });
});

void addDays;

describe("Google yorum istegi mesaji", async () => {
  const { reviewMessage, waLink } = await import("@/lib/whatsapp");
  it("ilk isim, salon ve baglantiyi icerir; WhatsApp linkine dogru kodlanir", () => {
    const text = reviewMessage({ name: "Mehmet Kaya", salon: "Özar Kuaför", link: "https://g.page/r/abc/review" });
    expect(text).toContain("Merhaba Mehmet,");
    expect(text).toContain("Özar Kuaför");
    expect(text.endsWith("https://g.page/r/abc/review")).toBe(true);
    const href = waLink("+905321234567", text);
    expect(href.startsWith("https://wa.me/905321234567?text=")).toBe(true);
    expect(decodeURIComponent(href.split("text=")[1]!)).toBe(text);
  });
});
