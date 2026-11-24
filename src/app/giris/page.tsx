import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { loginAction } from "../auth-actions";

export const metadata = { title: "Giriş" };

export default async function LoginPage() {
  if (await getSession()) redirect("/panel");
  return (
    <AuthShell
      title="Tekrar hoş geldiniz"
      subtitle="Salon panelinize giriş yapın."
      footer={<>Salonunuz henüz kayıtlı değil mi? <Link href="/kayit" className="font-semibold text-fg underline-offset-4 hover:underline">Salon oluşturun</Link></>}
    >
      <ActionForm action={loginAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={200} placeholder="ornek@salon.com" />
        </div>
        <div>
          <label className="label" htmlFor="password">Şifre</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
        </div>
        <SubmitButton className="btn btn-primary w-full">Giriş yap</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
