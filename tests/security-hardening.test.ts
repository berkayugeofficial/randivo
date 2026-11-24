/**
 * Guvenlik sertlestirmeleri: istemci IP'si sahteciligi, push adresi (SSRF), bildirim yonlendirmesi.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ipFromHeaders } from "../src/lib/client-ip";
import { isAllowedPushEndpoint } from "../src/lib/push-endpoint";
import { MAX_VOICE_DAYS, voiceDayError, voiceSearchDays } from "../src/lib/voice-rules";

describe("telefon asistani tarih siniri", () => {
  const today = "2030-03-10"; // Pazar

  it("bugunden 1 hafta sonrasina kadar randevu verir, otesini ve gecmisi reddeder", () => {
    expect(MAX_VOICE_DAYS).toBe(7);
    expect(voiceDayError("2030-03-10", today)).toBeNull();
    expect(voiceDayError("2030-03-17", today)).toBeNull(); // gelecek pazar dahil
    expect(voiceDayError("2030-03-18", today)).toMatch(/1 hafta/);
    expect(voiceDayError("2030-05-01", today)).toMatch(/1 hafta/);
    expect(voiceDayError("2030-03-09", today)).toMatch(/Gecmis/);
  });

  it("dolu gun icin alternatif ararken sinirin disina cikmaz", () => {
    expect(voiceSearchDays("2030-03-15", today)).toEqual(["2030-03-15", "2030-03-16", "2030-03-17"]);
    expect(voiceSearchDays("2030-03-10", today)).toHaveLength(8);
  });
});

describe("istemci IP'si (rate limit atlatmaya karsi)", () => {
  const h = (o: Record<string, string>) => new Headers(o);

  it("X-Forwarded-For'un ilk (istemcinin yazdigi) degerine guvenmez", () => {
    // Saldirgan "1.1.1.1" yazar, proxy gercek adresi sona ekler
    expect(ipFromHeaders(h({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }), undefined)).toBe("203.0.113.9");
  });

  it("x-real-ip varsa onu, ayarlanmis baslik varsa sadece onu kullanir", () => {
    expect(ipFromHeaders(h({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "1.1.1.1" }), undefined)).toBe("198.51.100.7");
    expect(ipFromHeaders(h({ "cf-connecting-ip": "192.0.2.5", "x-real-ip": "1.1.1.1" }), "cf-connecting-ip")).toBe("192.0.2.5");
    expect(ipFromHeaders(h({ "x-real-ip": "1.1.1.1" }), "cf-connecting-ip")).toBe("unknown");
    expect(ipFromHeaders(h({}), undefined)).toBe("unknown");
  });
});

describe("push aboneligi adresi (SSRF)", () => {
  it("sadece bilinen tarayici push servislerine izin verir", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=abc")).toBe(true);
  });

  it("ic ag, baska siteler ve hileli adresler reddedilir", () => {
    for (const bad of [
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/admin",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.com/x",
      "https://evilfcm.googleapis.com/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "kotu-adres",
    ]) expect(isAllowedPushEndpoint(bad), bad).toBe(false);
  });
});

describe("bildirim tiklamasi sadece kendi sitemize gider", () => {
  // sw.js'deki kurali aynen calistir
  const src = readFileSync("public/sw.js", "utf8");
  const rule = /\/\^\\\/\(\?!\[\/\\\\\]\)\//.test(src);
  const re = /^\/(?![/\\])/;

  it("sw.js protokolsuz baglantiyi reddeden kurali kullanir", () => {
    expect(rule).toBe(true);
    expect(re.test("/panel?gun=2026-11-27")).toBe(true);
    expect(re.test("//kotu-site.com")).toBe(false);
    expect(re.test("/\\kotu-site.com")).toBe(false);
    expect(re.test("https://kotu-site.com")).toBe(false);
  });
});
