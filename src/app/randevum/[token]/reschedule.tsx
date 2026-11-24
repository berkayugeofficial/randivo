"use client";
import { useEffect, useState, useTransition } from "react";
import { CalendarClock } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { DayStrip, TimeGrid, dayLabel } from "@/components/slot-picker";
import { manageTimesAction, rescheduleBookingAction } from "../../s/[slug]/actions";

/** Musteri randevusunun saatini kendisi degistirir: once dugme, tiklayinca gun/saat secimi acilir. */
export function RescheduleCard({ token, days, today, initialDay, staffName }: {
  token: string; days: string[]; today: string; initialDay: string; staffName: string;
}) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(days.includes(initialDay) ? initialDay : days[0]!);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();

  useEffect(() => {
    if (!open) return;
    setTime("");
    startLoading(async () => {
      const r = await manageTimesAction({ token, day });
      if (r.ok) { setTimes(r.times); setError(null); }
      else { setTimes([]); setError(r.error); }
    });
  }, [open, token, day]);

  if (!open) {
    return (
      <div className="card mt-4 p-4 sm:p-5">
        <p className="text-sm font-medium">Saat size uymuyor mu?</p>
        <p className="mt-0.5 mb-3 text-[13px] text-fg-3">İptal etmeden başka bir gün veya saate alabilirsiniz.</p>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
          <CalendarClock className="size-4" />Saati değiştir
        </button>
      </div>
    );
  }

  return (
    <ActionForm action={rescheduleBookingAction} className="card mt-4 p-4 sm:p-5">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="time" value={time} />
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Yeni gün ve saat</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Vazgeç</button>
      </div>
      <DayStrip days={days} today={today} day={day} onDay={setDay} />
      <p className="mb-3 text-[13px] font-medium capitalize text-fg-2">{dayLabel(day)} · {staffName}</p>
      <TimeGrid times={times} loading={loading} error={error} time={time} onTime={setTime} />
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="tabular min-w-0 truncate text-[13px] text-fg-3">{time ? `${dayLabel(day)} · ${time}` : "Saat seçilmedi"}</p>
        <SubmitButton className="btn btn-primary shrink-0" disabled={!time}>Yeni saate al</SubmitButton>
      </div>
    </ActionForm>
  );
}
