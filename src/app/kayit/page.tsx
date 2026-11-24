import Link from "next/link";
import { redirect } from "next/navigation";
import { MailOpen } from "lucide-react";
import { getSession } from "@/lib/auth";
import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Salon hesabı" };

/** Kayit herkese acik degil: salon hesabi yoneticinin gonderdigi davet linkiyle acilir (/kayit/<jeton>). */
export default async function RegisterInfoPage() {
  if (await getSession()) redirect("/panel");
  return (
    <AuthShell
      title="Salon hesabı davetle açılır"
      subtitle="Berber Randevu'yu kullanmak için size özel bir davet linki gönderiyoruz."
      footer={<>Hesabınız var mı? <Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Giriş yapın</Link></>}
    >
      <div className="flex gap-3 rounded-xl bg-surface-2 p-4 text-[14px] text-fg-2">
        <MailOpen className="mt-0.5 size-5 shrink-0 text-fg-3" />
        <p>
          Davet linkiniz varsa, size gönderilen mesajdaki linke dokunun; kayıt formu açılacak.
          Linkiniz yoksa ya da süresi dolduysa bizimle iletişime geçin, yenisini gönderelim.
        </p>
      </div>
    </AuthShell>
  );
}
