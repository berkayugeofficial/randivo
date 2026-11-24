"use client";
import { useEffect, useState } from "react";
import { relativeDayText, smsReminderText, SMS_SINGLE_LIMIT } from "@/lib/sms-text";

const OPTIONS = [2, 3, 4, 6, 12, 24, 48];

/** tz'deki yerel gun (YYYY-MM-DD) */
const localDay = (d: Date, tz: string) => d.toLocaleDateString("en-CA", { timeZone: tz });
const time = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const longDay = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: tz, day: "numeric", month: "long", weekday: "long" }).format(d);
const shortDay = (d: Date, tz: string) => new Intl.DateTimeFormat("tr-TR", { timeZone: tz, day: "numeric", month: "long" }).format(d);

/**
 * "Ne zaman gonderilsin" secimi + canli SMS onizlemesi.
 * Ornek: SMS simdi gonderilseydi, secilen sure sonraki (yarim saate yuvarlanmis) randevu icin mesaj nasil olurdu.
 * Asil gonderimde gun metni ayni fonksiyonla (relativeDayText) hesaplanir.
 */
export function SmsTiming({ initialHours, windowStart, windowEnd, salonName, timezone, sampleLink }: {
  initialHours: number; windowStart: string; windowEnd: string; salonName: string; timezone: string; sampleLink: string;
}) {
  const [hours, setHours] = useState(initialHours);
  // Sunucu ve tarayici saati farkli olabilir: ornek sadece tarayicida hesaplanir
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  let preview: { text: string; at: string } | null = null;
  if (now) {
    const half = 30 * 60_000;
    const appt = new Date(Math.ceil((now.getTime() + hours * 3600_000) / half) * half);
    const today = localDay(now, timezone);
    const tomorrow = localDay(new Date(now.getTime() + 86_400_000), timezone);
    const day = localDay(appt, timezone);
    const dayText = relativeDayText({ day, today, tomorrow, long: longDay(appt, timezone) });
    const dayShort = relativeDayText({ day, today, tomorrow, long: shortDay(appt, timezone) });
    preview = {
      text: smsReminderText({ name: "Ahmet Yılmaz", salon: salonName, dayText, dayShort, time: time(appt, timezone), link: sampleLink }),
      at: `${dayText} ${time(appt, timezone)}`,
    };
  }

  return (
    <>
      <div>
        <label className="label" htmlFor="hoursBefore">Ne zaman gönderilsin</label>
        <select className="input" id="hoursBefore" name="hoursBefore" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {OPTIONS.map((h) => <option key={h} value={h}>Randevudan {h} saat önce</option>)}
        </select>
      </div>
      <div>
        <span className="label">Gönderilebilecek saatler</span>
        <div className="grid grid-cols-2 gap-2">
          <input className="input tabular" type="time" name="windowStart" defaultValue={windowStart} aria-label="Başlangıç" />
          <input className="input tabular" type="time" name="windowEnd" defaultValue={windowEnd} aria-label="Bitiş" />
        </div>
      </div>
      <div className="sm:col-span-2 rounded-xl bg-surface-2 p-3.5" aria-live="polite">
        {preview ? (
          <>
            <p className="text-xs font-medium text-fg-3">
              Örnek: şimdi gönderilseydi, {preview.at} randevusu için ({preview.text.length} karakter
              {preview.text.length <= SMS_SINGLE_LIMIT ? ", tek SMS" : ", 2 SMS"})
            </p>
            {preview.text.length > SMS_SINGLE_LIMIT && (
              <p className="mt-0.5 text-xs text-fg-3">Uygulama kısa bir alan adıyla yayınlandığında mesaj tek SMS'e sığar.</p>
            )}
            <p className="mt-1 text-[13px] break-words text-fg-2">{preview.text}</p>
          </>
        ) : (
          <p className="text-xs text-fg-3">Örnek mesaj hazırlanıyor…</p>
        )}
      </div>
    </>
  );
}
