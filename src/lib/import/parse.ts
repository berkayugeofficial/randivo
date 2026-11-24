/**
 * Musteri listesi ice aktarma: dosya cozumleyici.
 * Tarayicida calisir (dosya sunucuya gonderilmez, sadece ad + telefon satirlari gider).
 * Saf fonksiyonlar; Node testlerinde de calisir.
 *
 * Desteklenen: CSV / TSV / TXT (UTF-8, UTF-16, Windows-1254), Excel (.xlsx .xlsm .xls .xlsb),
 * OpenDocument (.ods .fods), Apple Numbers, vCard (.vcf - iPhone/Android/Google rehberi), JSON,
 * ve serbest metin ("Ahmet Yilmaz 0532 123 45 67" satirlari).
 */
import { normalizePhone } from "../phone";

export type Table = { rows: string[][]; sheets?: string[]; sheet?: string };
export type ParsedSource =
  | { kind: "table"; format: string; table: Table }
  | { kind: "contacts"; format: string; contacts: RawContact[] };
export type RawContact = { name: string; phones: string[]; ref: string };
export type Mapping = { header: boolean; nameCols: number[]; phoneCols: number[] };

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_ROWS = 20_000;

/* ------------------------------------------------------------------ */
/* Yardimcilar                                                         */
/* ------------------------------------------------------------------ */

export const fold = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, " ").trim();

export function cleanName(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** Bir hucrede birden cok numara olabilir: "0532.. / 0533..", "a ::: b", "a; b" */
export function splitPhones(cell: string): string[] {
  const parts = cell.split(/\s*(?::::|[\/;|\n]|,(?=\s*[+0-9(])|\bve\b|\bveya\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const n = normalizePhone(p);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Metin kodlamasini tahmin ederek cozer: BOM -> UTF-8 (hatasizsa) -> Windows-1254 (Turkce Excel CSV) */
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder("utf-8").decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1254").decode(b);
  }
}

/* ------------------------------------------------------------------ */
/* CSV / TSV                                                           */
/* ------------------------------------------------------------------ */

export function detectDelimiter(text: string): string | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  if (!lines.length) return null;
  let best: { d: string; score: number } | null = null;
  for (const d of ["\t", ";", ",", "|"]) {
    const counts = lines.map((l) => splitCsvLine(l, d).length);
    const multi = counts.filter((c) => c > 1).length;
    if (multi < Math.ceil(lines.length * 0.6)) continue;
    // En tutarli sutun sayisi kazanir
    const mode = [...counts].sort((a, b) => counts.filter((x) => x === b).length - counts.filter((x) => x === a).length)[0]!;
    const score = counts.filter((c) => c === mode).length * 10 + mode;
    if (!best || score > best.score) best = { d, score };
  }
  return best?.d ?? null;
}

function splitCsvLine(line: string, d: string): string[] {
  return parseCsv(line, d)[0] ?? [];
}

/** RFC 4180 uyumlu CSV: tirnakli alanlar, kacisli tirnak ("") ve alan icinde satir sonu */
export function parseCsv(text: string, d: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else q = false;
      } else field += c;
    } else if (c === '"' && field.trim() === "") {
      q = true;
      field = "";
    } else if (c === d) {
      row.push(field); field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
      if (rows.length > MAX_ROWS) break;
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ""));
}

/* ------------------------------------------------------------------ */
/* vCard (.vcf)                                                        */
/* ------------------------------------------------------------------ */

function decodeQuotedPrintable(s: string, charset: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(s.charCodeAt(i) & 0xff);
  }
  try {
    return new TextDecoder(charset || "utf-8").decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

const unescapeV = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");

export function parseVcf(text: string): RawContact[] {
  // QP yumusak satir sonlari ve satir katlama (RFC 6350 3.2)
  const unfolded = text.replace(/=\r?\n/g, "").replace(/\r?\n[ \t]/g, "");
  const out: RawContact[] = [];
  let cur: { fn?: string; n?: string; org?: string; tels: { v: string; cell: boolean }[] } | null = null;
  let idx = 0;
  for (const raw of unfolded.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^BEGIN:VCARD$/i.test(line)) { cur = { tels: [] }; continue; }
    if (/^END:VCARD$/i.test(line)) {
      if (cur) {
        idx++;
        const nParts = (cur.n ?? "").split(";").map((x) => x.trim());
        // N: Soyad;Ad;IkinciAd;Onek;Sonek
        const fromN = [nParts[3], nParts[1], nParts[2], nParts[0], nParts[4]].filter(Boolean).join(" ");
        const name = cleanName(cur.fn || fromN || cur.org || "");
        const tels = [...cur.tels].sort((a, b) => Number(b.cell) - Number(a.cell));
        const phones: string[] = [];
        for (const t of tels) for (const p of splitPhones(t.v)) if (!phones.includes(p)) phones.push(p);
        out.push({ name, phones, ref: `Kişi ${idx}` });
        if (out.length >= MAX_ROWS) break;
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    let value = line.slice(colon + 1);
    const [propRaw, ...params] = head.split(";");
    const prop = (propRaw ?? "").replace(/^item\d+\./i, "").toUpperCase();
    const p = params.join(";").toUpperCase();
    if (/ENCODING=QUOTED-PRINTABLE|(^|;)QUOTED-PRINTABLE/.test(p)) {
      value = decodeQuotedPrintable(value, /CHARSET=([^;:]+)/.exec(p)?.[1]?.toLowerCase() ?? "utf-8");
    }
    value = unescapeV(value);
    if (prop === "FN") cur.fn = value;
    else if (prop === "N") cur.n = value;
    else if (prop === "ORG") cur.org = value.replace(/;/g, " ");
    else if (prop === "TEL") cur.tels.push({ v: value.replace(/^tel:/i, ""), cell: /CELL|MOBILE|IPHONE/.test(p) });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* JSON                                                                */
/* ------------------------------------------------------------------ */

export function jsonToTable(text: string): Table | null {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (data && typeof data === "object" && !Array.isArray(data)) {
    // { "musteriler": [...] } gibi sarmalanmis diziler
    const arr = Object.values(data).find(Array.isArray);
    data = arr ?? [data];
  }
  if (!Array.isArray(data) || !data.length) return null;
  if (data.every(Array.isArray)) return { rows: (data as unknown[][]).slice(0, MAX_ROWS).map((r) => r.map(cellStr)) };
  const objs = data.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, MAX_ROWS);
  const keys = [...new Set(objs.flatMap((o) => Object.keys(o)))];
  return { rows: [keys, ...objs.map((o) => keys.map((k) => cellStr(o[k])))] };
}

function cellStr(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) return v.map(cellStr).join(" / ");
  if (typeof v === "object") return Object.values(v as object).map(cellStr).join(" / ");
  return String(v);
}

/* ------------------------------------------------------------------ */
/* Serbest metin: "Ahmet Yilmaz - 0532 123 45 67"                      */
/* ------------------------------------------------------------------ */

const PHONE_IN_TEXT = /(\+?\d[\d\s().-]{8,}\d)/g;

export function freeTextToContacts(text: string): RawContact[] {
  const out: RawContact[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const phones = [...line.matchAll(PHONE_IN_TEXT)].map((m) => normalizePhone(m[1]!)).filter((p): p is string => !!p);
    if (!phones.length && !line.trim()) return;
    const name = cleanName(line.replace(PHONE_IN_TEXT, " ").replace(/[-–—:|,;\t]+/g, " "));
    out.push({ name, phones: [...new Set(phones)], ref: `Satır ${i + 1}` });
  });
  return out.slice(0, MAX_ROWS);
}

/* ------------------------------------------------------------------ */
/* Sutun tespiti                                                       */
/* ------------------------------------------------------------------ */

const NAME_KEYS = ["ad soyad", "adi soyadi", "ad soyadi", "isim soyisim", "isim", "ismi", "adi", "ad", "name", "full name", "display name",
  "musteri", "musteri adi", "kisi", "unvan", "contact", "nickname"];
const FIRST_KEYS = ["first name", "given name", "ad", "adi", "isim"];
const LAST_KEYS = ["last name", "family name", "surname", "soyad", "soyadi", "soyisim"];
const PHONE_KEYS = ["telefon", "tel", "telefon no", "telefon numarasi", "cep", "cep telefonu", "gsm", "phone", "mobile", "mobile phone",
  "cell", "numara", "number", "phone 1 value", "phone 2 value", "primary phone", "home phone", "business phone", "whatsapp"];

const matches = (h: string, keys: string[]) => keys.includes(h) || keys.some((k) => k.length > 3 && h.includes(k));

export function detectMapping(rows: string[][]): Mapping {
  const width = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
  const sample = rows.slice(0, 300);
  const head = (rows[0] ?? []).map(fold);

  const phoneRatio = (c: number, from: number) => {
    const vals = sample.slice(from).map((r) => r[c] ?? "").filter(Boolean);
    return vals.length ? vals.filter((v) => splitPhones(v).length > 0).length / vals.length : 0;
  };
  const letterRatio = (c: number, from: number) => {
    const vals = sample.slice(from).map((r) => r[c] ?? "").filter(Boolean);
    return vals.length ? vals.filter((v) => /\p{L}{2,}/u.test(v) && !splitPhones(v).length).length / vals.length : 0;
  };

  // 1) Baslik satiri varsa anahtar kelimelerle
  const headerPhone = head.map((h, i) => (matches(h, PHONE_KEYS) ? i : -1)).filter((i) => i >= 0);
  const firstRowHasPhone = (rows[0] ?? []).some((v) => splitPhones(v).length > 0);
  if (headerPhone.length && !firstRowHasPhone) {
    const phoneCols = headerPhone.filter((c) => phoneRatio(c, 1) > 0).sort((a, b) => phoneRatio(b, 1) - phoneRatio(a, 1));
    const first = head.findIndex((h) => FIRST_KEYS.includes(h));
    const last = head.findIndex((h) => LAST_KEYS.includes(h) || LAST_KEYS.some((k) => h.includes(k)));
    const full = head.findIndex((h, i) => i !== first && i !== last && matches(h, NAME_KEYS) && !matches(h, LAST_KEYS));
    let nameCols: number[] = [];
    if (full >= 0 && (first < 0 || /soyad|full|display|musteri/.test(head[full]!))) nameCols = [full];
    else nameCols = [first, last].filter((i) => i >= 0);
    if (!nameCols.length && full >= 0) nameCols = [full];
    if (!nameCols.length) {
      const best = [...Array(width).keys()].filter((c) => !phoneCols.includes(c)).sort((a, b) => letterRatio(b, 1) - letterRatio(a, 1))[0];
      if (best !== undefined) nameCols = [best];
    }
    return { header: true, nameCols, phoneCols: phoneCols.length ? phoneCols : headerPhone.slice(0, 1) };
  }

  // 2) Baslik yoksa iceriğe gore
  const hasHeader = !firstRowHasPhone && (rows[0] ?? []).every((v) => !/\d{6,}/.test(v)) && rows.length > 1 && phoneRatio(0, 1) >= 0;
  const from = hasHeader && rows.length > 1 ? 1 : 0;
  const cols = [...Array(width).keys()];
  const phoneCols = cols.filter((c) => phoneRatio(c, from) >= 0.3).sort((a, b) => phoneRatio(b, from) - phoneRatio(a, from));
  const nameCol = cols.filter((c) => !phoneCols.includes(c)).sort((a, b) => letterRatio(b, from) - letterRatio(a, from))[0];
  const header = hasHeader && phoneCols.length > 0 && !splitPhones(rows[0]?.[phoneCols[0]!] ?? "").length;
  return { header, nameCols: nameCol !== undefined ? [nameCol] : [], phoneCols: phoneCols.slice(0, 3) };
}

export function tableToContacts(rows: string[][], m: Mapping): RawContact[] {
  const out: RawContact[] = [];
  rows.slice(m.header ? 1 : 0, MAX_ROWS + 1).forEach((r, i) => {
    const name = cleanName(m.nameCols.map((c) => r[c] ?? "").join(" "));
    const phones: string[] = [];
    for (const c of m.phoneCols) for (const p of splitPhones(r[c] ?? "")) if (!phones.includes(p)) phones.push(p);
    if (!name && !phones.length && r.every((x) => !x)) return;
    out.push({ name, phones, ref: `Satır ${i + (m.header ? 2 : 1)}` });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Dosya -> kaynak                                                     */
/* ------------------------------------------------------------------ */

const SHEET_EXT = /\.(xlsx|xlsm|xltx|xls|xlsb|xlt|ods|fods|numbers|xml|dif|sylk|slk|prn|wk[1-4]|wb[1-3]|qpw)$/i;

/**
 * Dosyayi cozer. Tablo bicimleri SheetJS ile (yalnizca gerektiginde yuklenir), metin bicimleri dahili cozumleyiciyle.
 */
export async function parseSource(name: string, buf: ArrayBuffer, sheetName?: string): Promise<ParsedSource> {
  if (buf.byteLength > MAX_FILE_BYTES) throw new Error("Dosya çok büyük (en fazla 15 MB).");
  const bytes = new Uint8Array(buf.slice(0, 8));
  const isZipOrOle = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);

  if (SHEET_EXT.test(name) || isZipOrOle) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buf, { type: "array", dense: true, cellDates: false, cellHTML: false, cellFormula: false, sheetRows: MAX_ROWS + 1 });
    const sheets = wb.SheetNames;
    const pick = sheetName && sheets.includes(sheetName)
      ? sheetName
      : sheets.reduce((best, s) => (rowCount(wb.Sheets[s]) > rowCount(wb.Sheets[best]) ? s : best), sheets[0]!);
    const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[pick]!, { header: 1, raw: true, defval: "", blankrows: false });
    const rows = raw.map((r) => r.map(cellStr)).filter((r) => r.some((x) => x !== ""));
    return { kind: "table", format: (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "excel").toUpperCase(), table: { rows, sheets, sheet: pick } };

    function rowCount(ws: unknown) {
      const ref = (ws as { ["!ref"]?: string } | undefined)?.["!ref"];
      return ref ? XLSX.utils.decode_range(ref).e.r : 0;
    }
  }

  const text = decodeText(buf);
  return parseText(text, name);
}

export function parseText(text: string, name = ""): ParsedSource {
  const t = text.replace(/^﻿/, "");
  if (/\.vcf$|\.vcard$/i.test(name) || /BEGIN:VCARD/i.test(t.slice(0, 2000))) {
    return { kind: "contacts", format: "VCF", contacts: parseVcf(t) };
  }
  if (/\.json$/i.test(name) || /^\s*[[{]/.test(t)) {
    const table = jsonToTable(t);
    if (table) return { kind: "table", format: "JSON", table };
  }
  const d = detectDelimiter(t);
  if (d) return { kind: "table", format: d === "\t" ? "TSV" : "CSV", table: { rows: parseCsv(t, d) } };
  return { kind: "contacts", format: "Metin", contacts: freeTextToContacts(t) };
}
