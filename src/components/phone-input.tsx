"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { formatTrPhone, groupTrDigits as group, nationalDigits } from "@/lib/phone-format";

export { formatTrPhone };

/**
 * Turkiye telefonu icin ulke kodu sabit (+90) alan; numara yazdikca "(532) 493 14 77" bicimine girer.
 * Forma gorunen metin gider ("(532) 493 14 77"); sunucudaki normalizePhone bunu +905324931477 yapar.
 * Yapistirilan "0532...", "+90 532..." gibi yazimlar da dogru ayiklanir.
 */

/** Bicimli metinde n. rakamdan hemen sonraki imlec konumu */
function caretAfterDigits(s: string, n: number): number {
  if (n <= 0) return s.startsWith("(") ? 1 : 0;
  let seen = 0;
  for (let i = 0; i < s.length; i++) {
    if (/\d/.test(s[i]!) && ++seen === n) return i + 1;
  }
  return s.length;
}

function TrFlag() {
  return (
    <svg viewBox="0 0 1200 800" className="h-3.5 w-[21px] shrink-0 rounded-[2px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.15)]" aria-hidden>
      <rect width="1200" height="800" fill="#e30a17" />
      <circle cx="425" cy="400" r="200" fill="#fff" />
      <circle cx="475" cy="400" r="160" fill="#e30a17" />
      <polygon fill="#fff" points="583.334,400 764.235,458.779 652.431,304.894 652.431,495.106 764.235,341.221" />
    </svg>
  );
}

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type"> & {
  /** Kontrollu kullanim: gorunen metin (formatTrPhone ile) */
  value?: string;
  defaultValue?: string | null;
  onValueChange?: (formatted: string) => void;
};

export function PhoneInput({ value, defaultValue, onValueChange, className, placeholder = "(5xx) xxx xx xx", ...rest }: Props) {
  const controlled = value !== undefined;
  const initial = formatTrPhone(defaultValue);
  const [inner, setInner] = useState(initial);
  const shown = controlled ? value : inner;
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  // Bicimlendirme sonrasi imleci yazilan rakamin hemen arkasina koy
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [shown]);

  // Form sifirlaninca (React 19 form action sonrasi) baslangic degerine don
  useEffect(() => {
    const form = ref.current?.form;
    if (!form || controlled) return;
    const onReset = () => setInner(initial);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [controlled, initial]);

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const pos = e.target.selectionStart ?? raw.length;
    let before = raw.slice(0, pos).replace(/\D/g, "").length;
    let digits = nationalDigits(raw);
    const prevDigits = nationalDigits(shown);

    // Sadece ")" veya bosluk silindiyse, onundeki rakami sil (yoksa geri tusu takilir)
    if (raw.length < shown.length && digits === prevDigits && before > 0) {
      digits = digits.slice(0, before - 1) + digits.slice(before);
      before -= 1;
    }
    // Basa 0 / 90 yapistirildiysa rakam sayaci kayar: imleci sona al
    const stripped = raw.replace(/\D/g, "").length - digits.length;
    const next = group(digits);
    caret.current = stripped > 0 && digits.length > prevDigits.length ? next.length : caretAfterDigits(next, Math.min(before, digits.length));

    if (!controlled) setInner(next);
    onValueChange?.(next);
  }

  return (
    <div
      className={clsx(
        "flex h-11 w-full items-center rounded-xl border border-line-strong bg-surface transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand-soft",
        className,
      )}
    >
      <span className="flex h-full shrink-0 items-center gap-2 border-r border-line pl-3.5 pr-3 text-[15px] text-fg-2 select-none">
        <TrFlag />
        <span className="tabular">+90</span>
      </span>
      <input
        ref={ref}
        type="tel"
        inputMode="tel"
        maxLength={15}
        pattern="\(\d{3}\) \d{3} \d{2} \d{2}"
        title="10 haneli numara girin, örn. (532) 493 14 77"
        placeholder={placeholder}
        {...rest}
        value={shown}
        onChange={onChange}
        className="tabular h-full min-w-0 flex-1 rounded-r-xl bg-transparent px-3 text-[15px] text-fg outline-none placeholder:text-fg-3"
      />
    </div>
  );
}
