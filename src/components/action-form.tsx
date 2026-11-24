"use client";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import clsx from "clsx";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import type { ActionResult } from "@/lib/action";

type Props = {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
  /** Basari mesajini gosterme (kucuk durum dugmeleri icin) */
  quiet?: boolean;
};

/** Server Action'a baglanan form: bekleme durumu, hata ve basari mesajlarini gosterir. */
export function ActionForm({ action, children, className, resetOnSuccess, confirm, quiet }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  const showMsg = state?.message && !(quiet && state.ok);
  // Alanlar "display: contents" fieldset icinde: grid/flex "gap" calisir ama "space-y-*"
  // formun dogrudan cocuklarina (fieldset) uygulanir ve etkisiz kalir. Bu siniflari fieldset'e tasi.
  const tokens = (className ?? "").split(/\s+/).filter(Boolean);
  const spacing = tokens.filter((t) => /^space-y-/.test(t));
  const formClass = tokens.filter((t) => !/^space-y-/.test(t)).join(" ") || undefined;
  return (
    <form
      ref={ref}
      action={formAction}
      className={formClass}
      aria-busy={pending}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <fieldset disabled={pending} className={clsx("contents", spacing)}>
        {children}
      </fieldset>
      {(showMsg || state?.fieldErrors) && (
        <div
          role="status"
          className={clsx(
            "col-span-full mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px]",
            state?.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad",
          )}
        >
          {state?.ok ? <CircleCheck className="mt-px size-4 shrink-0" /> : <CircleAlert className="mt-px size-4 shrink-0" />}
          <div className="min-w-0 break-words">
            {showMsg && <p>{state!.message}</p>}
            {state?.fieldErrors && (
              <ul className="mt-0.5 opacity-90">
                {Object.entries(state.fieldErrors).map(([k, v]) => <li key={k}>{v}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}
    </form>
  );
}

export function SubmitButton({ children, className = "btn btn-primary", disabled }: {
  children: React.ReactNode; className?: string; disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled}>
      {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
