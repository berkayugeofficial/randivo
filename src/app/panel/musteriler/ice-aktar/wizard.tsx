"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowLeft, BookUser, CircleAlert, CircleCheck, ClipboardPaste, FileSpreadsheet, FileUp, LoaderCircle, Search, ShieldCheck, Upload,
} from "lucide-react";
import {
  detectMapping, MAX_FILE_BYTES, parseSource, parseText, tableToContacts, type Mapping, type ParsedSource, type RawContact,
} from "@/lib/import/parse";
import { checkExistingAction, importCustomersAction } from "../actions";

type Status = "new" | "same" | "rename" | "dup" | "nophone" | "noname";
type Entry = { key: number; name: string; phone: string; ref: string; status: Status; existingName?: string; selected: boolean };
type Filter = "all" | "new" | "existing" | "problem";

const ACCEPT = ".csv,.tsv,.txt,.vcf,.vcard,.json,.xlsx,.xlsm,.xls,.xlsb,.ods,.fods,.numbers,text/csv,text/vcard,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet";
const PAGE = 100;

// Tarayicinin rehber secici API'si (Android Chrome). iPhone Safari web sitelerine rehber erisimi vermez.
type PickedContact = { name?: string[]; tel?: string[] };
type ContactsApi = { select: (props: string[], opts: { multiple: boolean }) => Promise<PickedContact[]> };
const contactsApi = (): ContactsApi | null =>
  typeof navigator !== "undefined" && "contacts" in navigator && "ContactsManager" in window
    ? (navigator as unknown as { contacts: ContactsApi }).contacts
    : null;

const fold = (s: string) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
const colName = (i: number) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : "");

export function ImportWizard() {
  const [step, setStep] = useState<"pick" | "map" | "review" | "done">("pick");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [source, setSource] = useState<ParsedSource | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [pasted, setPasted] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number } | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [device, setDevice] = useState<"picker" | "ios" | "other">("other");

  useEffect(() => {
    if (contactsApi()) setDevice("picker");
    else if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) setDevice("ios");
  }, []);

  /* ---------- 1a) Telefon rehberinden tek dokunusla (Android) ---------- */
  async function pickContacts() {
    const api = contactsApi();
    if (!api) return;
    setError(null);
    try {
      const picked = await api.select(["name", "tel"], { multiple: true });
      if (!picked.length) return; // kullanici vazgecti
      setFileName("Telefon rehberi");
      setBuffer(null);
      setSource(null);
      void buildEntries(picked.map((c, i) => ({ name: (c.name?.[0] ?? "").trim(), phones: c.tel ?? [], ref: `Rehber ${i + 1}` })));
    } catch {
      setError("Rehber açılamadı. Dosya yükleyerek devam edebilirsiniz.");
    }
  }

  /* ---------- 1) Dosya / metin ---------- */
  async function loadFile(file: File) {
    setError(null);
    if (file.size > MAX_FILE_BYTES) return setError("Dosya çok büyük (en fazla 15 MB).");
    setBusy("Dosya okunuyor…");
    try {
      const buf = await file.arrayBuffer();
      setFileName(file.name);
      setBuffer(buf);
      handleSource(await parseSource(file.name, buf));
    } catch (e) {
      setError(e instanceof Error && e.message.includes("büyük") ? e.message : "Dosya okunamadı. Farklı bir biçimde kaydedip tekrar deneyin (ör. CSV veya XLSX).");
    } finally {
      setBusy(null);
    }
  }

  function loadText() {
    setError(null);
    if (!pasted.trim()) return setError("Önce listeyi yapıştırın.");
    setFileName("Yapıştırılan metin");
    setBuffer(null);
    handleSource(parseText(pasted));
  }

  function handleSource(src: ParsedSource) {
    setSource(src);
    if (src.kind === "table") {
      if (!src.table.rows.length) return setError("Dosyada veri bulunamadı.");
      const m = detectMapping(src.table.rows);
      setMapping(m);
      setStep("map");
    } else {
      if (!src.contacts.length) return setError("Dosyada kişi bulunamadı.");
      void buildEntries(src.contacts);
    }
  }

  async function changeSheet(name: string) {
    if (!buffer) return;
    setBusy("Sayfa okunuyor…");
    try {
      const src = await parseSource(fileName, buffer, name);
      setSource(src);
      if (src.kind === "table") setMapping(detectMapping(src.table.rows));
    } finally {
      setBusy(null);
    }
  }

  /* ---------- 2) Kisiler -> onizleme satirlari ---------- */
  async function buildEntries(contacts: RawContact[]) {
    setBusy("Kayıtlı müşterilerle karşılaştırılıyor…");
    setError(null);
    try {
      const list: Entry[] = [];
      const seen = new Set<string>();
      let key = 0;
      for (const c of contacts) {
        if (!c.phones.length) {
          list.push({ key: key++, name: c.name, phone: "", ref: c.ref, status: "nophone", selected: false });
          continue;
        }
        for (const phone of c.phones) {
          const dup = seen.has(phone);
          seen.add(phone);
          list.push({ key: key++, name: c.name, phone, ref: c.ref, status: dup ? "dup" : c.name ? "new" : "noname", selected: !dup && !!c.name });
        }
      }
      const phones = [...seen];
      const res = await checkExistingAction(phones);
      if (!res.ok) throw new Error(res.error);
      for (const e of list) {
        const ex = e.phone ? res.existing[e.phone] : undefined;
        if (ex !== undefined && e.status !== "dup") {
          e.existingName = ex;
          e.status = !e.name || fold(ex) === fold(e.name) ? "same" : "rename";
          e.selected = false;
        }
      }
      setEntries(list);
      setShown(PAGE);
      setFilter("all");
      setStep("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Karşılaştırma yapılamadı.");
    } finally {
      setBusy(null);
    }
  }

  /* ---------- 3) Kaydet ---------- */
  // Yeni kayitlar eklenir; "farkli isim" satirlari isaretlendiyse sadece o kayitlarin ismi guncellenir
  const toImport = entries.filter((e) => e.selected && e.phone && e.name.trim() && ["new", "noname", "rename"].includes(e.status));
  async function runImport() {
    setError(null);
    const toRow = (e: Entry) => ({ name: e.name.trim().slice(0, 120), phone: e.phone });
    const batches: { rows: { name: string; phone: string }[]; updateNames: boolean }[] = [];
    const fresh = toImport.filter((e) => e.status !== "rename").map(toRow);
    const renames = toImport.filter((e) => e.status === "rename").map(toRow);
    for (let i = 0; i < fresh.length; i += 1000) batches.push({ rows: fresh.slice(i, i + 1000), updateNames: false });
    for (let i = 0; i < renames.length; i += 1000) batches.push({ rows: renames.slice(i, i + 1000), updateNames: true });
    const totals = { inserted: 0, updated: 0, skipped: 0 };
    let done = 0;
    try {
      for (const [bi, b] of batches.entries()) {
        done += b.rows.length;
        setBusy(`Kaydediliyor… ${done} / ${toImport.length}`);
        const final = bi === batches.length - 1;
        const r = await importCustomersAction({
          rows: b.rows, updateNames: b.updateNames, final,
          totals: final ? { inserted: totals.inserted, updated: totals.updated } : undefined,
        });
        if (!r.ok) throw new Error(r.error);
        totals.inserted += r.inserted;
        totals.updated += r.updated;
        totals.skipped += r.skipped;
      }
      setResult(totals);
      setStep("done");
    } catch (e) {
      setError((e instanceof Error ? e.message : "Kaydedilemedi.") + (totals.inserted ? ` (${totals.inserted} müşteri kaydedildi.)` : ""));
    } finally {
      setBusy(null);
    }
  }

  /* ---------- Hesaplanan ---------- */
  const counts = useMemo(() => ({
    new: entries.filter((e) => e.status === "new").length,
    existing: entries.filter((e) => e.status === "same" || e.status === "rename").length,
    rename: entries.filter((e) => e.status === "rename").length,
    problem: entries.filter((e) => e.status === "nophone" || e.status === "noname" || e.status === "dup").length,
  }), [entries]);

  const visible = useMemo(() => {
    const q = fold(query);
    return entries.filter((e) => {
      if (filter === "new" && e.status !== "new") return false;
      if (filter === "existing" && e.status !== "same" && e.status !== "rename") return false;
      if (filter === "problem" && !["nophone", "noname", "dup"].includes(e.status)) return false;
      if (q && !fold(e.name).includes(q) && !e.phone.includes(q.replace(/\D/g, "").replace(/^0/, "") || "@@")) return false;
      return true;
    });
  }, [entries, filter, query]);

  const selectable = (e: Entry) => !!e.phone && e.status !== "dup" && e.status !== "same";
  const setSelected = (keys: Set<number>, v: boolean) => setEntries((es) => es.map((e) => (keys.has(e.key) && selectable(e) ? { ...e, selected: v } : e)));
  const setName = (key: number, name: string) =>
    setEntries((es) => es.map((e) => (e.key === key ? { ...e, name, status: e.status === "noname" && name.trim() ? "new" : e.status, selected: e.status === "noname" && name.trim() ? true : e.selected } : e)));

  /* ================================================================ */
  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}

      {/* ---------------- 1. Kaynak secimi ---------------- */}
      {step === "pick" && (
        <>
          {device === "picker" && (
            <button type="button" onClick={() => void pickContacts()} disabled={!!busy}
              className="card flex w-full items-center gap-4 p-4 text-left transition hover:border-brand sm:p-5">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand"><BookUser className="size-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Telefon rehberinden seç</span>
                <span className="block text-sm text-fg-3">Rehberiniz açılır; müşterilerinizi işaretleyin ya da &quot;Tümünü seç&quot; deyin.</span>
              </span>
            </button>
          )}
          {device === "ios" && (
            <div className="card flex items-start gap-3 p-4 text-sm sm:p-5">
              <BookUser className="mt-0.5 size-5 shrink-0 text-fg-3" />
              <p className="text-fg-2">
                iPhone, web sitelerinin rehbere doğrudan erişmesine izin vermiyor. Rehberinizi 1 dakikada dosya olarak alıp aşağıya yükleyebilirsiniz:
                <b> Kişiler → Listeler → &quot;Tüm Kişiler&quot;e uzun basın → Dışa Aktar</b>, ardından &quot;Dosya yükle&quot;den bu dosyayı seçin.
              </p>
            </div>
          )}
          <div className="flex rounded-xl bg-surface-2 p-1 text-sm font-medium" role="tablist">
            {[["file", "Dosya yükle", FileUp], ["text", "Metin yapıştır", ClipboardPaste]].map(([k, label, Icon]) => {
              const I = Icon as typeof FileUp;
              return (
                <button key={k as string} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k as "file" | "text")}
                  className={clsx("flex flex-1 items-center justify-center gap-2 rounded-lg py-2 transition", mode === k ? "bg-surface text-fg shadow-card" : "text-fg-3")}>
                  <I className="size-4" />{label as string}
                </button>
              );
            })}
          </div>

          {mode === "file" ? (
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void loadFile(f); }}
              className={clsx(
                "card flex cursor-pointer flex-col items-center border-2 border-dashed px-6 py-12 text-center transition",
                drag ? "border-brand bg-brand-soft" : "border-line-strong hover:border-brand",
              )}
            >
              <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-surface-2 text-fg-2">
                {busy ? <LoaderCircle className="size-6 animate-spin" /> : <Upload className="size-6" />}
              </span>
              <p className="font-semibold">{busy ?? "Dosya seçin veya buraya sürükleyin"}</p>
              <p className="mt-1.5 max-w-sm text-sm text-fg-3">
                Excel (.xlsx, .xls), CSV, LibreOffice (.ods), Numbers, telefon rehberi (.vcf), JSON veya metin dosyası. En fazla 15 MB.
              </p>
              <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadFile(f); e.target.value = ""; }} />
            </label>
          ) : (
            <div className="card p-4 sm:p-5">
              <label className="label" htmlFor="paste">Her satıra bir kişi: isim ve telefon</label>
              <textarea id="paste" className="textarea font-mono text-sm" rows={10} value={pasted} onChange={(e) => setPasted(e.target.value)}
                placeholder={"Ahmet Yılmaz 0532 111 22 33\nMehmet Kaya - 0533 444 55 66\nAli Usta: +90 535 777 88 99"} />
              <p className="hint">Defterden, WhatsApp'tan veya Excel'den kopyaladığınız listeyi yapıştırabilirsiniz.</p>
              <button type="button" className="btn btn-primary mt-4" onClick={loadText}>Devam</button>
            </div>
          )}

          <div className="card space-y-3 p-4 text-sm sm:p-5">
            <p className="font-semibold">Rehberi dosya olarak nasıl alırım?</p>
            <ul className="space-y-2 text-fg-2">
              <li><b>iPhone:</b> Kişiler uygulaması → Listeler → listeye uzun basın → Dışa Aktar (.vcf). Ya da iCloud.com → Kişiler → Dışa Aktar.</li>
              <li><b>Android:</b> Kişiler → Düzelt ve yönet / Ayarlar → Kişileri dışa aktar (.vcf).</li>
              <li><b>Google Kişiler:</b> contacts.google.com → Dışa aktar → Google CSV veya vCard.</li>
              <li><b>Excel:</b> Dosyayı doğrudan yükleyin; ad ve telefon sütunları otomatik bulunur.</li>
            </ul>
          </div>
        </>
      )}

      {/* ---------------- 2. Sutun eslestirme ---------------- */}
      {step === "map" && source?.kind === "table" && mapping && (
        <div className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-ok-soft text-ok"><FileSpreadsheet className="size-5" /></span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{fileName}</p>
              <p className="text-xs text-fg-3">{source.format} · {source.table.rows.length.toLocaleString("tr-TR")} satır</p>
            </div>
          </div>

          {source.table.sheets && source.table.sheets.length > 1 && (
            <div className="mb-4">
              <label className="label">Sayfa</label>
              <select className="input" value={source.table.sheet} onChange={(e) => void changeSheet(e.target.value)}>
                {source.table.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}

          <p className="mb-3 text-sm text-fg-2">Sütunları otomatik bulduk. Yanlışsa düzeltin:</p>
          <MappingEditor rows={source.table.rows} mapping={mapping} onChange={setMapping} />

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setStep("pick")}><ArrowLeft className="size-4" />Geri</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!mapping.phoneCols.length || !!busy}
              onClick={() => void buildEntries(tableToContacts(source.table.rows, mapping))}
            >
              {busy && <LoaderCircle className="size-4 animate-spin" />}Önizle
            </button>
          </div>
        </div>
      )}

      {/* ---------------- 3. Onizleme ---------------- */}
      {step === "review" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Yeni müşteri" value={counts.new} tone="ok" active={filter === "new"} onClick={() => setFilter(filter === "new" ? "all" : "new")} />
            <Stat label="Zaten kayıtlı" value={counts.existing} sub={counts.rename ? `${counts.rename} farklı isimle` : undefined} active={filter === "existing"} onClick={() => setFilter(filter === "existing" ? "all" : "existing")} />
            <Stat label="Sorunlu" value={counts.problem} tone="warn" sub="numarasız, isimsiz, tekrar" active={filter === "problem"} onClick={() => setFilter(filter === "problem" ? "all" : "problem")} />
            <Stat label="Aktarılacak" value={toImport.length} tone="brand" />
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3" />
                <input className="input h-9 pl-9 text-sm" placeholder="Listede ara" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} />
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(new Set(visible.map((e) => e.key)), true)}>Tümünü seç</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set(visible.map((e) => e.key)), false)}>Seçimi kaldır</button>
            </div>

            <ul className="divide-y divide-line">
              {visible.slice(0, shown).map((e) => (
                <li key={e.key} className={clsx("flex items-center gap-3 px-3 py-2.5", !selectable(e) && "opacity-60")}>
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-[var(--brand)]"
                    checked={e.selected && selectable(e)}
                    disabled={!selectable(e)}
                    onChange={(ev) => setSelected(new Set([e.key]), ev.target.checked)}
                    aria-label={`${e.name || "İsimsiz"} seç`}
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      className="w-full truncate rounded-md bg-transparent px-1 py-0.5 text-sm font-medium outline-none hover:bg-surface-2 focus:bg-surface-2"
                      value={e.name}
                      placeholder="İsim girin"
                      maxLength={120}
                      onChange={(ev) => setName(e.key, ev.target.value)}
                      aria-label="İsim"
                    />
                    <p className="tabular truncate px-1 text-xs text-fg-3">
                      {e.phone ? e.phone.replace(/^\+90/, "0") : "Numara yok"} · {e.ref}
                      {e.status === "rename" && <> · kayıtlı: <span className="text-fg-2">{e.existingName}</span></>}
                    </p>
                  </div>
                  <StatusBadge s={e.status} />
                </li>
              ))}
              {visible.length === 0 && <li className="px-4 py-8 text-center text-sm text-fg-3">Gösterilecek kayıt yok.</li>}
            </ul>
            {visible.length > shown && (
              <button type="button" className="w-full border-t border-line py-3 text-sm font-medium text-brand hover:bg-surface-2" onClick={() => setShown((n) => n + PAGE * 5)}>
                {(visible.length - shown).toLocaleString("tr-TR")} kayıt daha göster
              </button>
            )}
          </div>

          {counts.rename > 0 && (
            <p className="rounded-xl bg-brand-soft px-4 py-3 text-[13px] text-fg-2">
              <b className="text-fg">{counts.rename} numara</b> sistemde farklı bir isimle kayıtlı. Bu satırları işaretlerseniz kayıtlı isim
              dosyadaki isimle güncellenir; işaretlemezseniz mevcut isim korunur.
            </p>
          )}

          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-[13px] text-fg-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-fg-3" />
            <p>
              Rehberinizde müşteriniz olmayan kişiler (aile, arkadaş) varsa seçimini kaldırın. Müşteri verileri yalnızca randevu hizmeti için
              kullanılır; salonunuzda kısa bir KVKK aydınlatma metni bulundurmanızı öneririz. Dosyanın kendisi sunucuya gönderilmez, sadece seçtiğiniz
              isim ve numaralar kaydedilir.
            </p>
          </div>

          <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 lg:bottom-4">
            <div className="card flex items-center justify-between gap-3 p-3 shadow-pop">
              <button type="button" className="btn btn-ghost" onClick={() => setStep(source?.kind === "table" ? "map" : "pick")}><ArrowLeft className="size-4" /><span className="max-sm:hidden">Geri</span></button>
              <button type="button" className="btn btn-primary" disabled={!toImport.length || !!busy} onClick={() => void runImport()}>
                {busy ? <><LoaderCircle className="size-4 animate-spin" />{busy}</> : `${toImport.length.toLocaleString("tr-TR")} müşteriyi içe aktar`}
              </button>
            </div>
          </div>
        </>
      )}

      {/* ---------------- 4. Sonuc ---------------- */}
      {step === "done" && result && (
        <div className="card flex flex-col items-center px-6 py-12 text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-ok-soft text-ok"><CircleCheck className="size-7" /></span>
          <p className="text-lg font-semibold">İçe aktarma tamamlandı</p>
          <p className="mt-1.5 text-sm text-fg-3">
            {result.inserted.toLocaleString("tr-TR")} yeni müşteri eklendi
            {result.updated > 0 && `, ${result.updated.toLocaleString("tr-TR")} müşterinin ismi güncellendi`}
            {result.skipped > 0 && `, ${result.skipped.toLocaleString("tr-TR")} kayıt zaten vardı`}.
          </p>
          <div className="mt-6 flex gap-2">
            <Link href="/panel/musteriler" className="btn btn-primary">Müşterilere git</Link>
            <button type="button" className="btn btn-secondary" onClick={() => { setStep("pick"); setEntries([]); setResult(null); setPasted(""); }}>Başka liste yükle</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Alt bilesenler ---------------- */

function MappingEditor({ rows, mapping, onChange }: { rows: string[][]; mapping: Mapping; onChange: (m: Mapping) => void }) {
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length));
  const cols = [...Array(width).keys()];
  const label = (c: number) => (mapping.header && rows[0]?.[c] ? `${colName(c)} · ${rows[0][c]}` : `Sütun ${colName(c)}`);
  const sample = rows.slice(mapping.header ? 1 : 0, (mapping.header ? 1 : 0) + 4);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label">İsim sütunu</label>
          <select className="input" value={mapping.nameCols[0] ?? ""} onChange={(e) => onChange({ ...mapping, nameCols: [Number(e.target.value), ...mapping.nameCols.slice(1)].filter((x) => !Number.isNaN(x)) })}>
            {cols.map((c) => <option key={c} value={c}>{label(c)}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Soyad sütunu <span className="font-normal text-fg-3">(ayrıysa)</span></label>
          <select className="input" value={mapping.nameCols[1] ?? ""} onChange={(e) => onChange({ ...mapping, nameCols: [mapping.nameCols[0], ...(e.target.value === "" ? [] : [Number(e.target.value)])].filter((x): x is number => x !== undefined) })}>
            <option value="">Yok</option>
            {cols.map((c) => <option key={c} value={c}>{label(c)}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Telefon sütunu</label>
          <select className="input" value={mapping.phoneCols[0] ?? ""} onChange={(e) => onChange({ ...mapping, phoneCols: [Number(e.target.value)] })}>
            {cols.map((c) => <option key={c} value={c}>{label(c)}</option>)}
          </select>
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-2">
        <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={mapping.header} onChange={(e) => onChange({ ...mapping, header: e.target.checked })} />
        İlk satır başlık (aktarılmasın)
      </label>
      <div className="overflow-hidden rounded-xl border border-line">
        <p className="border-b border-line bg-surface-2 px-3 py-2 text-xs font-medium text-fg-3">Örnek satırlar</p>
        <ul className="divide-y divide-line text-sm">
          {sample.map((r, i) => {
            const c = tableToContacts([r], { ...mapping, header: false })[0];
            return (
              <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="truncate">{c?.name || <span className="text-fg-3">İsim yok</span>}</span>
                <span className="tabular shrink-0 text-fg-2">{c?.phones[0]?.replace(/^\+90/, "0") ?? <span className="text-warn">Numara okunamadı</span>}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {mapping.phoneCols.length > 1 && <p className="hint">Birden çok telefon sütunu bulundu; tüm geçerli numaralar aynı kişiye eklenecek.</p>}
    </div>
  );
}

function Stat({ label, value, sub, tone, active, onClick }: { label: string; value: number; sub?: string; tone?: "ok" | "warn" | "brand"; active?: boolean; onClick?: () => void }) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      className={clsx("card px-3.5 py-3 text-left transition", onClick && "hover:border-line-strong", active && "ring-2 ring-ink")}
    >
      <p className="text-xs font-medium text-fg-3">{label}</p>
      <p className={clsx("tabular mt-1 text-xl font-semibold", tone === "ok" && "text-ok", tone === "warn" && value > 0 && "text-warn", tone === "brand" && "text-brand")}>
        {value.toLocaleString("tr-TR")}
      </p>
      {sub && <p className="truncate text-[11px] text-fg-3">{sub}</p>}
    </Comp>
  );
}

function StatusBadge({ s }: { s: Status }) {
  const m: Record<Status, [string, string]> = {
    new: ["Yeni", "bg-ok-soft text-ok"],
    same: ["Kayıtlı", "bg-surface-2 text-fg-3"],
    rename: ["Farklı isim", "bg-brand-soft text-brand-strong"],
    dup: ["Tekrar", "bg-surface-2 text-fg-3"],
    nophone: ["Numara yok", "bg-warn-soft text-warn"],
    noname: ["İsim yok", "bg-warn-soft text-warn"],
  };
  return <span className={clsx("chip shrink-0", m[s][1])}>{m[s][0]}</span>;
}
