import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { registerAction } from "../auth-actions";

export const metadata = { title: "Salon oluştur" };

export default async function RegisterPage() {
  if (await getSession()) redirect("/panel");
  return (
    <AuthShell
      title="Salonunuzu oluşturun"
      subtitle="Birkaç dakikada randevu almaya başlayın."
      footer={<>Hesabınız var mı? <Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Giriş yapın</Link></>}
    >
      <ActionForm action={registerAction} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="salonName">Salon adı</label>
            <input className="input" id="salonName" name="salonName" required maxLength={120} placeholder="Usta Kuaför" />
          </div>
          <div>
            <label className="label" htmlFor="slug">Salon kısa adı</label>
            <input className="input" id="slug" name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,48}[a-z0-9]" maxLength={50} placeholder="usta-kuafor" />
          </div>
        </div>
        <p className="hint -mt-2">Kısa ad yalnızca küçük harf, rakam ve tire içerebilir.</p>
        <div>
          <label className="label" htmlFor="ownerName">Adınız soyadınız</label>
          <input className="input" id="ownerName" name="ownerName" required maxLength={120} autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input className="input" id="email" name="email" type="email" required maxLength={200} autoComplete="email" placeholder="ornek@salon.com" />
        </div>
        <div>
          <label className="label" htmlFor="password">Şifre</label>
          <input className="input" id="password" name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
          <p className="hint">En az 10 karakter; harf ve rakam içermeli.</p>
        </div>
        <SubmitButton className="btn btn-primary w-full">Salonu oluştur</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
