import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { sameName } from "@/lib/names";
import { detectMapping, parseSource, parseText, splitPhones, tableToContacts, type ParsedSource } from "@/lib/import/parse";

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const contactsOf = (src: ParsedSource) =>
  src.kind === "contacts" ? src.contacts : tableToContacts(src.table.rows, detectMapping(src.table.rows));

describe("isim eslestirme", () => {
  it("ayni kisi sayilanlar", () => {
    expect(sameName("Mehmet", "Mehmet Kaya")).toBe(true);
    expect(sameName("Ahmet Bey", "Ahmet Yılmaz")).toBe(true);
    expect(sameName("ŞÜKRÜ öztürk", "Şükrü Öztürk")).toBe(true);
    expect(sameName("Kemal abi", "Kemal")).toBe(true);
  });
  it("farkli kisi sayilanlar", () => {
    expect(sameName("Ayşe", "Mehmet Kaya")).toBe(false);
    expect(sameName("Ali Kaya", "Mehmet Kaya")).toBe(false);
  });
});

describe("telefon bolme", () => {
  it("bir hucredeki birden cok numarayi ayirir", () => {
    expect(splitPhones("0532 111 22 33 / 0533 444 55 66")).toEqual(["+905321112233", "+905334445566"]);
    expect(splitPhones("+90 532 111 22 33 ::: 05321112233")).toEqual(["+905321112233"]);
    expect(splitPhones("yok")).toEqual([]);
  });
});

describe("CSV", () => {
  it("noktali virgullu Turkce Excel CSV (Windows-1254)", async () => {
    // "Ad Soyad;Telefon\nŞükrü Öztürk;0532 111 22 33\n" Windows-1254 baytlari
    const text = "Ad Soyad;Telefon\nŞükrü Öztürk;0532 111 22 33\nÇağrı Işık;(0533) 444-55-66\n";
    const map: Record<string, number> = { Ş: 0xde, ü: 0xfc, Ö: 0xd6, ö: 0xf6, Ç: 0xc7, ğ: 0xf0, ı: 0xfd, I: 0x49, ş: 0xfe };
    const bytes = Uint8Array.from([...text].map((c) => map[c] ?? c.charCodeAt(0)));
    const src = await parseSource("liste.csv", bytes.buffer);
    expect(contactsOf(src)).toEqual([
      { name: "Şükrü Öztürk", phones: ["+905321112233"], ref: "Satır 2" },
      { name: "Çağrı Işık", phones: ["+905334445566"], ref: "Satır 3" },
    ]);
  });

  it("Google Kisiler CSV (ad + soyad ayri, birden cok telefon)", async () => {
    const csv = 'First Name,Middle Name,Last Name,Phone 1 - Label,Phone 1 - Value\nAhmet,,Yılmaz,Mobile,"+90 532 111 22 33 ::: 0212 555 66 77"\n';
    const c = contactsOf(await parseSource("contacts.csv", enc(csv)));
    expect(c[0]).toMatchObject({ name: "Ahmet Yılmaz", phones: ["+905321112233", "+902125556677"] });
  });

  it("basliksiz CSV: sutunlar icerikten bulunur", () => {
    const c = contactsOf(parseText("05321112233,Mehmet Kaya\n05334445566,Ali Veli\n", "x.csv"));
    expect(c.map((x) => [x.name, x.phones[0]])).toEqual([["Mehmet Kaya", "+905321112233"], ["Ali Veli", "+905334445566"]]);
  });

  it("tirnak icinde virgul ve satir sonu", () => {
    const c = contactsOf(parseText('isim,tel\n"Yılmaz, Ahmet","0532 111 22 33"\n', "a.csv"));
    expect(c[0]).toMatchObject({ name: "Yılmaz, Ahmet", phones: ["+905321112233"] });
  });
});

describe("vCard", () => {
  it("iPhone vCard 3.0", () => {
    const vcf = "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Yılmaz;Ahmet;;;\r\nFN:Ahmet Yılmaz\r\nitem1.TEL;type=CELL;type=pref:+90 532 111 22 33\r\nTEL;type=HOME:0212 555 66 77\r\nEND:VCARD\r\n";
    expect(contactsOf(parseText(vcf, "kisiler.vcf"))).toEqual([
      { name: "Ahmet Yılmaz", phones: ["+905321112233", "+902125556677"], ref: "Kişi 1" },
    ]);
  });
  it("Android vCard 2.1 (quoted-printable Turkce isim, katlanmis satir)", () => {
    const vcf = [
      "BEGIN:VCARD", "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=C3=96zt=C3=BCrk;=C5=9E=C3=BC=",
      "kr=C3=BC;;;",
      "TEL;CELL:05321112233",
      "END:VCARD",
      "BEGIN:VCARD", "VERSION:2.1", "FN:Numarasız Kişi", "END:VCARD",
    ].join("\n");
    const c = contactsOf(parseText(vcf));
    expect(c[0]).toMatchObject({ name: "Şükrü Öztürk", phones: ["+905321112233"] });
    expect(c[1]).toMatchObject({ name: "Numarasız Kişi", phones: [] });
  });
});

describe("Excel ve diger bicimler", () => {
  const sheet = [["Müşteri Adı", "Cep Telefonu", "Not"], ["Emre Şahin", 5321112233, "VIP"], ["Burak Çelik", "0533 444 55 66", ""]];
  for (const bookType of ["xlsx", "xls", "ods", "xlsb"] as const) {
    it(`.${bookType}`, async () => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet), "Musteriler");
      const out = XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer;
      const c = contactsOf(await parseSource(`liste.${bookType}`, out));
      expect(c.map((x) => [x.name, x.phones[0]])).toEqual([["Emre Şahin", "+905321112233"], ["Burak Çelik", "+905334445566"]]);
    });
  }

  it("JSON", () => {
    const c = contactsOf(parseText(JSON.stringify({ musteriler: [{ ad: "Can Arslan", telefon: "05321112233" }] }), "a.json"));
    expect(c[0]).toMatchObject({ name: "Can Arslan", phones: ["+905321112233"] });
  });

  it("serbest metin / defterden yapistirma", () => {
    const c = contactsOf(parseText("Ahmet abi - 0532 111 22 33\nKemal: 0 533 444 55 66\n"));
    expect(c.map((x) => [x.name, x.phones[0]])).toEqual([["Ahmet abi", "+905321112233"], ["Kemal", "+905334445566"]]);
  });
});
