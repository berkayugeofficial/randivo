"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import clsx from "clsx";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { DayStrip, ManualTime, Step, TimeGrid, addDays, dayLabel } from "@/components/slot-picker";
import { Avatar } from "@/components/ui";
import { getSlotsAction, rescheduleAction } from "../../../actions";

/** Randevunun gununu/saatini (ve istenirse berberini) degistirir; hizmet ve musteri ayni kalir. */
export function RescheduleForm({ id, serviceId, staff, currentStaffId, initialDay, today, current }: {
  id: string; serviceId: string; staff: { id: string; name: string }[]; currentStaffId: string;
  initialDay: string; today: string; current: string;
}) {
  const [staffId, setStaffId] = useState(currentStaffId);
  const [day, setDay] = useState(initialDay);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const days = useMemo(() => Array.from({ length: 30 }, (_, i) => addDays(today, i)), [today]);

  useEffect(() => {
    setTime("");
    startLoading(async () => {
      const r = await getSlotsAction({ day, serviceId, staffId, excludeId: id });
      if (r.ok) { setTimes(r.times); setError(null); }
      else { setTimes([]); setError(r.error); }
    });
  }, [id, serviceId, staffId, day]);

  return (
    <ActionForm action={rescheduleAction} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="strict" value={manual ? "0" : "1"} />

      {staff.length > 1 && (
        <Step n={1} title="Berber">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
            {staff.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStaffId(s.id)}
                aria-pressed={staffId === s.id}
                className={clsx(
                  "flex shrink-0 items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-sm transition",
                  staffId === s.id ? "border-ink bg-ink text-ink-fg" : "border-line hover:border-line-strong",
                )}
              >
                <Avatar name={s.name} size={26} />
                {s.name}
              </button>
            ))}
          </div>
        </Step>
      )}

      <Step
        n={staff.length > 1 ? 2 : 1}
        title="Yeni gün ve saat"
        aside={
          <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-3">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={manual} onChange={(e) => { setManual(e.target.checked); setTime(""); }} />
            Elle saat gir
          </label>
        }
      >
        <DayStrip days={days} today={today} day={day} onDay={setDay} />
        <p className="mb-3 text-[13px] font-medium capitalize text-fg-2">{dayLabel(day)}</p>
        {manual ? (
          <ManualTime time={time} onTime={setTime} />
        ) : (
          <>
            <input type="hidden" name="time" value={time} />
            <TimeGrid times={times} loading={loading} error={error} time={time} onTime={setTime} />
          </>
        )}
      </Step>

      <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 lg:bottom-4">
        <div className="card flex items-center justify-between gap-3 p-3 shadow-pop">
          <div className="min-w-0 pl-1">
            <p className="truncate text-xs text-fg-3 line-through">{current}</p>
            <p className="tabular truncate text-sm font-semibold">{time ? `${dayLabel(day)} · ${time}` : "Yeni saat seçin"}</p>
          </div>
          <SubmitButton className="btn btn-primary shrink-0" disabled={!time}>Saati değiştir</SubmitButton>
        </div>
      </div>
      <p className="text-[13px] text-fg-3">
        Müşteriye yeni saat için tekrar hatırlatma gider. İsterseniz takvimden WhatsApp ile hemen de haber verebilirsiniz.
      </p>
    </ActionForm>
  );
}
