import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BotCheck } from "@/components/bot-check";
import { AuthShell } from "@/components/auth-shell";
import { forgotPasswordAction } from "../auth-actions";

export const metadata = { title: "Şifremi unuttum" };

export default async function ForgotPasswordPage() {
  if (await getSession()) redirect("/panel");
  return (
    <AuthShell
      title="Şifrenizi mi unuttunuz?"
      subtitle="E-posta adresinizi girin, yeni şifre belirlemeniz için bir bağlantı gönderelim."
      footer={<>Şifrenizi hatırladınız mı? <Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Giriş yapın</Link></>}
    >
      <ActionForm action={forgotPasswordAction} className="space-y-4" resetOnSuccess>
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={200} placeholder="ornek@salon.com" />
        </div>
        <BotCheck />
        <SubmitButton className="btn btn-primary w-full">Sıfırlama bağlantısı gönder</SubmitButton>
      </ActionForm>
      <p className="hint mt-4">
        Çalışan hesabınız varsa ve e-postanıza erişemiyorsanız salon sahibinden size yeni bir hesap açmasını isteyin.
      </p>
    </AuthShell>
  );
}
