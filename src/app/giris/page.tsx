import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { getSession } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BotCheck } from "@/components/bot-check";
import { AuthShell } from "@/components/auth-shell";
import { loginAction } from "../auth-actions";

export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sifre?: string }> }) {
  if (await getSession()) redirect("/panel");
  const resetDone = (await searchParams).sifre === "yenilendi";
  return (
    <AuthShell
      title="Tekrar hoş geldiniz"
      subtitle="Salon panelinize giriş yapın."
      footer={<>Salonunuz henüz kayıtlı değil mi? <Link href="/kayit" className="font-semibold text-fg underline-offset-4 hover:underline">Nasıl hesap açılır?</Link></>}
    >
      {resetDone && (
        <p role="status" className="mb-5 flex items-start gap-2 rounded-xl bg-ok-soft px-3 py-2.5 text-[13px] text-ok">
          <CircleCheck className="mt-px size-4 shrink-0" />
          Şifreniz değiştirildi. Yeni şifrenizle giriş yapabilirsiniz.
        </p>
      )}
      <ActionForm action={loginAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={200} placeholder="ornek@salon.com" />
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="label" htmlFor="password">Şifre</label>
            <Link href="/sifremi-unuttum" className="text-[13px] font-medium text-fg-3 underline-offset-4 hover:text-fg hover:underline">Şifremi unuttum</Link>
          </div>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
        </div>
        <BotCheck />
        <SubmitButton className="btn btn-primary w-full">Giriş yap</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
