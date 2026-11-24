"use client";
import { useActionState } from "react";
import { CircleAlert, KeyRound, MessageCircle } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/action-form";
import { ownerResetLinkAction, type LinkResult } from "../../actions";

/** Destek: e-posta ulasmazsa salon sahibine WhatsApp'tan gonderilecek sifre sifirlama linki */
export function OwnerResetLink({ tenantId }: { tenantId: string }) {
  const [state, action] = useActionState<LinkResult, FormData>(ownerResetLinkAction, null);
  if (state?.ok) {
    const text = `Merhaba ${state.to.split(" ")[0]}, Berber Randevu şifrenizi bu linkten yenileyebilirsiniz (1 saat geçerli): ${state.link}`;
    return (
      <div className="rounded-xl bg-surface-2 p-3">
        <p className="text-[13px] font-medium">Şifre sıfırlama linki ({state.to}) · 1 saat geçerli, tek kullanımlık</p>
        <code className="mt-2 block text-[12px] break-all">{state.link}</code>
        <div className="mt-2 flex flex-wrap gap-2">
          <CopyButton text={state.link} label="Kopyala" className="btn-sm" />
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
            <MessageCircle className="size-4" />WhatsApp
          </a>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="tenantId" value={tenantId} />
      <SubmitButton className="btn btn-ghost btn-sm"><KeyRound className="size-4" />Sahibine şifre sıfırlama linki</SubmitButton>
      {state && !state.ok && <span className="flex items-center gap-1 text-[13px] text-bad"><CircleAlert className="size-4" />{state.error}</span>}
    </form>
  );
}
