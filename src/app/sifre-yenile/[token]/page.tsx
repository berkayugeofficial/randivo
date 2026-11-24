import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { sha256 } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { resetPasswordAction } from "../../auth-actions";

// Token adres cubugunda: baska siteye Referer ile sizmasin
export const metadata: Metadata = { title: "Yeni şifre", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let hint: string | null = null;
  if (TOKEN_RE.test(token)) {
    const rows = await db.execute<{ email_hint: string }>(sql`select * from auth_find_reset(${sha256(token)})`);
    hint = rows[0]?.email_hint ?? null;
  }

  if (!hint) {
    return (
      <AuthShell
        title="Bağlantı geçersiz"
        subtitle="Bu şifre sıfırlama bağlantısının süresi dolmuş ya da daha önce kullanılmış."
        footer={<Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Girişe dön</Link>}
      >
        <Link href="/sifremi-unuttum" className="btn btn-primary w-full">Yeni bağlantı iste</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Yeni şifre belirleyin"
      subtitle={`${hint} hesabı için yeni şifrenizi girin. Tüm cihazlardaki oturumlar kapatılacak.`}
      footer={<Link href="/giris" className="font-semibold text-fg underline-offset-4 hover:underline">Girişe dön</Link>}
    >
      <ActionForm action={resetPasswordAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <div>
          <label className="label" htmlFor="password">Yeni şifre</label>
          <input className="input" id="password" name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
          <p className="hint">En az 10 karakter; harf ve rakam içermeli.</p>
        </div>
        <div>
          <label className="label" htmlFor="password2">Yeni şifre (tekrar)</label>
          <input className="input" id="password2" name="password2" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
        </div>
        <SubmitButton className="btn btn-primary w-full">Şifreyi değiştir</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
