import type { Metadata } from "next";
import Link from "next/link";
import { consumeEmailVerification } from "@/lib/email-verification";
import { limit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { AuthShell } from "@/components/auth-shell";

// Token adres cubugunda: baska siteye Referer ile sizmasin, arama motoruna girmesin
export const metadata: Metadata = { title: "E-posta doğrulama", referrer: "no-referrer", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const allowed = await limit("verifyEmailPerIp", await clientIp());
  const ok = allowed && (await consumeEmailVerification(token));

  const footer = <Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Giriş sayfası</Link>;
  return ok ? (
    <AuthShell title="E-postanız doğrulandı" subtitle="Teşekkürler. Şifrenizi unutursanız sıfırlama bağlantısı bu adrese gönderilecek." footer={footer}>
      <Link href="/panel" className="btn btn-primary w-full">Panele git</Link>
    </AuthShell>
  ) : (
    <AuthShell
      footer={footer}
      title="Bağlantı geçersiz"
      subtitle={allowed
        ? "Bu doğrulama bağlantısının süresi dolmuş ya da daha önce kullanılmış. Panelde Hesabım sayfasından yeni bağlantı isteyebilirsiniz."
        : "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin."}
    >
      <Link href="/panel/hesap" className="btn btn-primary w-full">Hesabım</Link>
    </AuthShell>
  );
}
