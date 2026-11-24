"use client";
import { useActionState } from "react";
import { CircleAlert } from "lucide-react";
import { SubmitButton } from "@/components/action-form";
import { regenerateBackupCodesAction, type SetupResult } from "../../actions";
import { BackupCodes } from "../../backup-codes";

export function RegenerateCodes({ left }: { left: number }) {
  const [state, action] = useActionState<SetupResult, FormData>(regenerateBackupCodesAction, null);
  if (state?.ok) return <BackupCodes codes={state.codes} />;
  return (
    <form action={action} className="space-y-2">
      <p className="text-[13px] text-fg-2">
        {left <= 3 ? "Yedek kodlarınız azaldı. " : ""}Yeni yedek kodlar için authenticator kodunuzu girin; eski kodlar geçersiz olur.
      </p>
      <div className="flex gap-2">
        <input className="input tabular max-w-[140px] text-center tracking-[0.2em]" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" aria-label="Authenticator kodu" />
        <SubmitButton className="btn btn-secondary">Yeni yedek kodlar</SubmitButton>
      </div>
      {state && !state.ok && (
        <p role="status" className="flex items-center gap-2 text-[13px] text-bad"><CircleAlert className="size-4" />{state.error}</p>
      )}
    </form>
  );
}
