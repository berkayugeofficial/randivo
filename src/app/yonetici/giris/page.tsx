import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getAdmin } from "@/lib/admin-auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BotCheck } from "@/components/bot-check";
import { adminLoginAction } from "../actions";

export const metadata = { title: "Giriş" };
export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect("/yonetici");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0e0f12] px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-bg p-6 shadow-2xl sm:p-8">
        <span className="flex size-11 items-center justify-center rounded-xl bg-ink text-ink-fg">
          <ShieldCheck className="size-5" />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Yazılım Yönetimi</h1>
        <p className="mt-1 mb-6 text-sm text-fg-3">Sadece yetkili yöneticiler içindir.</p>
        <ActionForm action={adminLoginAction} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">E-posta</label>
            <input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={200} />
          </div>
          <div>
            <label className="label" htmlFor="password">Şifre</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
          </div>
          <BotCheck />
          <SubmitButton className="btn btn-primary w-full">Giriş yap</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
