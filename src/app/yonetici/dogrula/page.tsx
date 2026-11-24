import { redirect } from "next/navigation";
import { ShieldCheck, Smartphone } from "lucide-react";
import { getAdminSession } from "@/lib/admin-auth";
import { pendingSetup } from "@/lib/admin-mfa";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { adminLogoutAction, verifyMfaAction } from "../actions";
import { SetupForm } from "./setup-form";

export const metadata = { title: "İki adımlı giriş" };
export const dynamic = "force-dynamic";

export default async function AdminVerifyPage() {
  const s = await getAdminSession();
  if (!s) redirect("/yonetici/giris");

  // Kod girilmis (tam oturum) ya da kurulum yeni bitti: ayni agac yapisi korunur ki
  // kurulum formundaki yedek kodlar (istemci durumu) sayfa yenilenince kaybolmasin.
  const setupMode = !s.totpEnabled || s.mfaOk;
  const setup = !s.mfaOk && !s.totpEnabled ? await pendingSetup(s.adminId, s.email) : null;

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0e0f12] px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-bg p-6 shadow-2xl sm:p-8">
        <span className="flex size-11 items-center justify-center rounded-xl bg-ink text-ink-fg">
          {setupMode ? <Smartphone className="size-5" /> : <ShieldCheck className="size-5" />}
        </span>

        {setupMode ? (
          <>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">{s.mfaOk ? "İki adımlı giriş hazır" : "İki adımlı girişi kurun"}</h1>
            <p className="mt-1 mb-5 text-sm text-fg-3">
              {s.mfaOk
                ? "Bundan sonra her girişte telefonunuzdaki kod istenecek."
                : "Yönetici paneli için zorunlu. Telefonunuza Google Authenticator ya da Microsoft Authenticator kurun, kodu okutun."}
            </p>
            <SetupForm qr={setup?.qr ?? null} secret={setup?.secret ?? null} />
          </>
        ) : (
          <>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">Doğrulama kodu</h1>
            <p className="mt-1 mb-5 text-sm text-fg-3">Authenticator uygulamasındaki 6 haneli kodu girin.</p>
            <ActionForm action={verifyMfaAction} className="space-y-4">
              <div>
                <label className="label" htmlFor="code">Kod</label>
                <input
                  className="input tabular text-center text-lg tracking-[0.3em]" id="code" name="code" required autoFocus
                  inputMode="text" autoComplete="one-time-code" maxLength={20} placeholder="123456"
                />
                <p className="hint">Telefonunuz yanınızda değilse yedek kodlarınızdan birini yazın (ör. abcd-efgh).</p>
              </div>
              <SubmitButton className="btn btn-primary w-full">Doğrula</SubmitButton>
            </ActionForm>
          </>
        )}

        {!s.mfaOk && (
          <form action={adminLogoutAction} className="mt-4 text-center">
            <button type="submit" className="text-[13px] text-fg-3 underline-offset-4 hover:text-fg hover:underline">Vazgeç ve çık</button>
          </form>
        )}
      </div>
    </div>
  );
}
