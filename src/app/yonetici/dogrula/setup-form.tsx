"use client";
import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { SubmitButton } from "@/components/action-form";
import { setupMfaAction, type SetupResult } from "../actions";
import { BackupCodes } from "../backup-codes";

/** Iki adimli giris kurulumu: QR okut, kodu gir, yedek kodlari kaydet */
export function SetupForm({ qr, secret }: { qr: string | null; secret: string | null }) {
  const [state, action] = useActionState<SetupResult, FormData>(setupMfaAction, null);

  if (state?.ok) {
    return (
      <div className="space-y-4">
        <BackupCodes codes={state.codes} />
        <Link href="/yonetici" className="btn btn-primary w-full">Kodları kaydettim, panele geç</Link>
      </div>
    );
  }
  // Zaten dogrulanmis oturumla bu sayfaya gelindi
  if (!qr || !secret) return <Link href="/yonetici" className="btn btn-primary w-full">Panele git</Link>;

  return (
    <form action={action} className="space-y-4">
      <div className="flex justify-center rounded-xl border border-line bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- sunucuda uretilen QR (data URL) */}
        <img src={qr} alt="Authenticator uygulamasıyla okutulacak QR kod" width={180} height={180} />
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-fg-3 hover:text-fg">QR okutamıyorum, anahtarı elle gireceğim</summary>
        <code className="mt-2 block rounded-lg bg-surface-2 px-3 py-2 text-[12px] break-all select-all">{secret.match(/.{1,4}/g)!.join(" ")}</code>
      </details>
      <div>
        <label className="label" htmlFor="code">Uygulamadaki 6 haneli kod</label>
        <input className="input tabular text-center text-lg tracking-[0.3em]" id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" />
      </div>
      {state && !state.ok && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-bad-soft px-3 py-2.5 text-[13px] text-bad">
          <CircleAlert className="mt-px size-4 shrink-0" />{state.error}
        </p>
      )}
      <SubmitButton className="btn btn-primary w-full">Kurulumu tamamla</SubmitButton>
    </form>
  );
}
