"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { Clock, LoaderCircle, Moon, Sun, Sunset, UserCheck } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Avatar } from "@/components/ui";
import { createAppointmentAction, getSlotsAction } from "../../actions";
import { lookupCustomerAction, searchCustomersAction, type CustomerHit } from "../../musteriler/actions";

/** +905321234567 -> 0532 123 45 67 (Turkiye cep); digerleri oldugu gibi */
const localPhone = (p: string) =>
  /^\+90\d{10}$/.test(p) ? `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9, 11)} ${p.slice(11)}` : p;

/**
 * Musteri alanlari: telefona ya da isme yazmaya baslayinca kayitli (ice aktarilan) musteriler listelenir;
 * birini secince isim ve telefon birlikte dolar. Kayitli olmayan musteri icin elle yazilmaya devam edilir.
 */
function CustomerFields() {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [known, setKnown] = useState<string | null>(null);
  const [field, setField] = useState<"phone" | "name" | null>(null); // listenin acik oldugu alan
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [hi, setHi] = useState(0);

  // Yazdikca ara (kisa gecikmeyle)
  useEffect(() => {
    if (!field) return;
    const q = query.trim();
    const enough = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, "").length >= 3 : q.length >= 2;
    if (!enough) { setHits([]); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await searchCustomersAction(q).catch(() => [] as CustomerHit[]);
      setHits(r);
      setHi(0);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [query, field]);

  // Tam numara elle yazildiysa (listeden secilmeden) kayitli musteriyi tani
  useEffect(() => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || known) return;
    const t = setTimeout(async () => {
      const r = await lookupCustomerAction(phone).catch(() => null);
      if (r) { setKnown(r.name); setName((n) => n || r.name); }
    }, 400);
    return () => clearTimeout(t);
  }, [phone, known]);

  function pick(h: CustomerHit) {
    setPhone(localPhone(h.phone));
    setName(h.name);
    setKnown(h.name);
    setField(null);
    setHits([]);
  }

  function onType(which: "phone" | "name", v: string) {
    if (which === "phone") setPhone(v); else setName(v);
    setKnown(null);
    setField(which);
    setQuery(v);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!field || hits.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % hits.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i - 1 + hits.length) % hits.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(hits[hi]!); }
    else if (e.key === "Escape") { setField(null); }
  }

  const open = (which: "phone" | "name") => field === which && (hits.length > 0 || searching);
  const list = (which: "phone" | "name") =>
    open(which) && (
      <ul
        id={`${which}-hits`}
        role="listbox"
        className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-xl border border-line bg-surface p-1 shadow-pop"
      >
        {hits.length === 0 ? (
          <li className="flex items-center gap-2 px-3 py-2.5 text-[13px] text-fg-3"><LoaderCircle className="size-3.5 animate-spin" />Aranıyor…</li>
        ) : hits.map((h, i) => (
          <li
            key={h.id}
            id={`${which}-hit-${i}`}
            role="option"
            aria-selected={i === hi}
            // mousedown: input odagini kaybetmeden sec
            onMouseDown={(e) => { e.preventDefault(); pick(h); }}
            onMouseEnter={() => setHi(i)}
            className={clsx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2", i === hi && "bg-surface-2")}
          >
            <Avatar name={h.name} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{h.name}</span>
              <span className="tabular block text-xs text-fg-3">{localPhone(h.phone)}</span>
            </span>
          </li>
        ))}
      </ul>
    );

  const comboProps = (which: "phone" | "name") => ({
    role: "combobox" as const,
    "aria-expanded": open(which),
    "aria-controls": `${which}-hits`,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": open(which) && hits.length ? `${which}-hit-${hi}` : undefined,
    onKeyDown,
    onBlur: () => setField((f) => (f === which ? null : f)),
    autoComplete: "off",
  });

  return (
    <>
      <div className="relative">
        <label className="label" htmlFor="customerPhone">Telefon</label>
        <input id="customerPhone" name="customerPhone" type="tel" inputMode="tel" className="input tabular" required maxLength={32}
          placeholder="0532 123 45 67" value={phone} onChange={(e) => onType("phone", e.target.value)} {...comboProps("phone")} />
        {list("phone")}
        {known && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ok"><UserCheck className="size-3.5" />Kayıtlı müşteri: {known}</p>}
      </div>
      <div className="relative">
        <label className="label" htmlFor="customerName">Ad soyad</label>
        <input id="customerName" name="customerName" className="input" required maxLength={120}
          placeholder="İsim yazın, kayıtlı müşteriler listelenir" value={name} onChange={(e) => onType("name", e.target.value)} {...comboProps("name")} />
        {list("name")}
      </div>
    </>
  );
}

type Svc = { id: string; name: string; durationMin: number; priceCents: number };
type Staff = { id: string; name: string };

const fmtPrice = (c: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(c / 100);
const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
function addDays(day: string, n: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function Step({ n, title, children, aside }: { n: number; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs text-fg-2">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function NewAppointmentForm({ services, staff, initialDay, today }: {
  services: Svc[]; staff: Staff[]; initialDay: string; today: string;
}) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [staffId, setStaffId] = useState("");
  const [day, setDay] = useState(initialDay);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(today, i)), [today]);
  const svc = services.find((s) => s.id === serviceId);

  useEffect(() => {
    if (!serviceId || !day) return;
    setTime("");
    startLoading(async () => {
      const r = await getSlotsAction({ day, serviceId, staffId });
      if (r.ok) { setTimes(r.times); setError(null); }
      else { setTimes([]); setError(r.error); }
    });
  }, [serviceId, staffId, day]);

  const groups = useMemo(() => {
    const g = [
      { label: "Sabah", icon: Sun, items: [] as string[] },
      { label: "Öğleden sonra", icon: Sunset, items: [] as string[] },
      { label: "Akşam", icon: Moon, items: [] as string[] },
    ];
    for (const t of times ?? []) {
      const h = Number(t.slice(0, 2));
      g[h < 12 ? 0 : h < 17 ? 1 : 2]!.items.push(t);
    }
    return g.filter((x) => x.items.length);
  }, [times]);

  const dayLabel = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));

  return (
    <ActionForm action={createAppointmentAction} className="space-y-4">
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="strict" value={manual ? "0" : "1"} />

      <Step n={1} title="Hizmet">
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setServiceId(s.id)}
              aria-pressed={serviceId === s.id}
              className={clsx(
                "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                serviceId === s.id ? "border-ink bg-surface-2 ring-1 ring-ink" : "border-line hover:border-line-strong",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{s.name}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-fg-3"><Clock className="size-3" />{s.durationMin} dk</span>
              </span>
              <span className="tabular text-sm font-semibold">{fmtPrice(s.priceCents)}</span>
            </button>
          ))}
        </div>
      </Step>

      {staff.length > 1 && (
        <Step n={2} title="Berber">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
            {[{ id: "", name: "Fark etmez" }, ...staff].map((s) => (
              <button
                key={s.id || "any"}
                type="button"
                onClick={() => setStaffId(s.id)}
                aria-pressed={staffId === s.id}
                className={clsx(
                  "flex shrink-0 items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-sm transition",
                  staffId === s.id ? "border-ink bg-ink text-ink-fg" : "border-line hover:border-line-strong",
                  !s.id && "pl-3.5",
                )}
              >
                {s.id && <Avatar name={s.name} size={26} />}
                {s.name}
              </button>
            ))}
          </div>
        </Step>
      )}

      <Step
        n={staff.length > 1 ? 3 : 2}
        title="Tarih ve saat"
        aside={
          <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-3">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={manual} onChange={(e) => { setManual(e.target.checked); setTime(""); }} />
            Elle saat gir
          </label>
        }
      >
        <div className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          {days.map((d) => {
            const sel = d === day;
            const wd = new Date(d + "T12:00:00Z").getUTCDay();
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDay(d)}
                aria-pressed={sel}
                className={clsx(
                  "flex w-12 shrink-0 flex-col items-center rounded-xl border py-2 transition",
                  sel ? "border-ink bg-ink text-ink-fg" : "border-line hover:border-line-strong",
                )}
              >
                <span className={clsx("text-[10px] font-medium uppercase", sel ? "opacity-70" : "text-fg-3")}>{d === today ? "Bugün" : SHORT[wd]}</span>
                <span className="tabular text-base font-semibold">{Number(d.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <p className="mb-3 text-[13px] font-medium capitalize text-fg-2">{dayLabel}</p>

        {manual ? (
          <div className="max-w-[200px]">
            <input name="time" type="time" className="input" step={300} value={time} onChange={(e) => setTime(e.target.value)} required aria-label="Saat" />
            <p className="hint">Çalışma saatleri dışında da randevu verebilirsiniz; çakışma yine kontrol edilir.</p>
          </div>
        ) : (
          <>
            <input type="hidden" name="time" value={time} />
            {loading ? (
              <p className="flex items-center gap-2 py-6 text-sm text-fg-3"><LoaderCircle className="size-4 animate-spin" />Boş saatler yükleniyor…</p>
            ) : error ? (
              <p className="py-4 text-sm text-bad">{error}</p>
            ) : times && times.length === 0 ? (
              <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-fg-3">Bu gün için boş saat yok. Başka bir gün seçin.</p>
            ) : (
              <div className="space-y-4">
                {groups.map((g) => (
                  <div key={g.label}>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-3"><g.icon className="size-3.5" />{g.label}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {g.items.map((t) => (
                        <button
                          type="button"
                          key={t}
                          onClick={() => setTime(t)}
                          aria-pressed={time === t}
                          className={clsx(
                            "tabular h-10 rounded-lg border text-sm font-medium transition",
                            time === t ? "border-brand bg-brand text-white" : "border-line hover:border-brand hover:text-brand",
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Step>

      <Step n={staff.length > 1 ? 4 : 3} title="Müşteri">
        <div className="grid gap-3 sm:grid-cols-2">
          <CustomerFields />
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">Not <span className="font-normal text-fg-3">(isteğe bağlı)</span></label>
            <textarea id="notes" name="notes" className="textarea" rows={2} maxLength={1000} placeholder="Örn. sakal da düzeltilecek" />
          </div>
        </div>
      </Step>

      {/* Ozet + gonder (mobilde altta sabit) */}
      <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 lg:bottom-4">
        <div className="card flex items-center justify-between gap-3 p-3 shadow-pop">
          <div className="min-w-0 pl-1">
            <p className="truncate text-sm font-semibold">{svc?.name ?? "Hizmet seçin"}</p>
            <p className="tabular truncate text-xs text-fg-3">
              {time ? `${dayLabel} · ${time}` : "Saat seçilmedi"}{svc ? ` · ${fmtPrice(svc.priceCents)}` : ""}
            </p>
          </div>
          <SubmitButton className="btn btn-primary">Randevuyu oluştur</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
