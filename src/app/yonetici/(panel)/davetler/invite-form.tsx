"use client";
import { useActionState } from "react";
import { CircleAlert, MessageCircle } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/action-form";
import { createInviteAction, type InviteResult } from "../../actions";

/** Davet linki uretir; link sadece bir kez gosterilir (veritabaninda ozeti tutulur). */
export function InviteForm() {
  const [state, action] = useActionState<InviteResult, FormData>(createInviteAction, null);
  const waText = state?.ok
    ? `Merhaba, Berber Randevu salon hesabınızı bu linkten oluşturabilirsiniz: ${state.link}`
    : "";
  return (
    <div>
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="note">Kimin için? (salon adı ya da not)</label>
          <input className="input" id="note" name="note" maxLength={120} placeholder="Usta Kuaför - Ahmet Bey" />
        </div>
        <div>
          <label className="label" htmlFor="days">Geçerlilik</label>
          <select className="input" id="days" name="days" defaultValue="7">
            <option value="1">1 gün</option>
            <option value="3">3 gün</option>
            <option value="7">7 gün</option>
            <option value="14">14 gün</option>
            <option value="30">30 gün</option>
          </select>
        </div>
        <SubmitButton>Davet linki oluştur</SubmitButton>
      </form>

      {state && !state.ok && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-bad-soft px-3 py-2.5 text-[13px] text-bad">
          <CircleAlert className="size-4" />{state.error}
        </p>
      )}
      {state?.ok && (
        <div role="status" className="mt-4 rounded-xl border border-ok/30 bg-ok-soft p-4">
          <p className="text-sm font-semibold text-ok">Davet linki hazır</p>
          <p className="mt-1 text-[13px] text-fg-2">Bu link sadece şimdi gösterilir. Kopyalayıp berbere gönderin; tek kullanımlıktır.</p>
          <code className="mt-3 block rounded-lg bg-surface px-3 py-2.5 text-[13px] break-all">{state.link}</code>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton text={state.link} label="Linki kopyala" className="btn-sm" />
            <a href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
              <MessageCircle className="size-4" />WhatsApp ile gönder
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
