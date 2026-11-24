import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { checkInvite } from "@/lib/invites";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BotCheck } from "@/components/bot-check";
import { AuthShell } from "@/components/auth-shell";
import { registerAction } from "../../auth-actions";

// Davet jetonu adres cubugunda: Referer ile sizmasin, arama motoruna girmesin
export const metadata: Metadata = { title: "Salon oluştur", referrer: "no-referrer", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function InviteRegisterPage({ params }: { params: Promise<{ token: string }> }) {
  if (await getSession()) redirect("/panel");
  const { token } = await params;
  const invite = await checkInvite(token);
  const footer = <>Hesabınız var mı? <Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Giriş yapın</Link></>;

  if (!invite) {
    return (
      <AuthShell title="Davet linki geçersiz" subtitle="Bu link kullanılmış, iptal edilmiş ya da süresi dolmuş. Bizden yeni bir davet linki isteyin." footer={footer}>
        <Link href="/giris" className="btn btn-secondary w-full">Giriş sayfası</Link>
      </AuthShell>
    );
  }

  const until = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" }).format(invite.expiresAt);
  return (
    <AuthShell
      title="Salonunuzu oluşturun"
      subtitle={`Davetiniz ${until} tarihine kadar geçerli. Kayıttan sonra salonunuz kısa bir onaydan geçecek.`}
      footer={footer}
    >
      <ActionForm action={registerAction} className="space-y-4">
        <input type="hidden" name="invite" value={token} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="salonName">Salon adı</label>
            <input className="input" id="salonName" name="salonName" required maxLength={120} placeholder="Usta Kuaför" defaultValue={invite.note ?? undefined} />
          </div>
          <div>
            <label className="label" htmlFor="slug">Salon kısa adı</label>
            <input className="input" id="slug" name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,48}[a-z0-9]" maxLength={50} placeholder="usta-kuafor" />
          </div>
        </div>
        <p className="hint -mt-2">Kısa ad yalnızca küçük harf, rakam ve tire içerebilir. Online randevu adresiniz bu olur.</p>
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
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-fg-2">
          <input type="checkbox" name="terms" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
          <span>
            <a href="/yasal/kosullar" target="_blank" rel="noopener" className="font-medium text-fg underline underline-offset-2">Kullanım koşullarını ve veri işleme ekini</a>{" "}
            okudum, kabul ediyorum.
          </span>
        </label>
        <BotCheck />
        <SubmitButton className="btn btn-primary w-full">Salonu oluştur</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
