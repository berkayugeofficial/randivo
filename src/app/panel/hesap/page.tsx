import { and, desc, eq, gt } from "drizzle-orm";
import { KeyRound, LogOut, MailCheck, MailWarning, MonitorSmartphone, UserRound } from "lucide-react";
import { withTenant } from "@/db/client";
import { sessions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { deviceLabel } from "@/lib/device";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Avatar, Badge, PageHeader, Section } from "@/components/ui";
import { logoutAction } from "../../auth-actions";
import { changeEmailAction, changePasswordAction, resendVerificationAction, revokeOtherSessionsAction, revokeSessionAction } from "./actions";

export const metadata = { title: "Hesabım" };

export default async function AccountPage() {
  const user = await requireUser();
  const list = await withTenant(user.tenantId, (tx) =>
    tx
      .select({ id: sessions.id, ip: sessions.ip, userAgent: sessions.userAgent, createdAt: sessions.createdAt })
      .from(sessions)
      .where(and(eq(sessions.userId, user.userId), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt)),
  );
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: user.timezone }).format(d);
  const others = list.filter((s) => s.id !== user.sessionId).length;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Hesabım" description="Şifrenizi değiştirin, açık oturumlarınızı yönetin." />

      <div className="space-y-5">
        {/* ---------------- Profil + e-posta dogrulama ---------------- */}
        <Section icon={UserRound} title="Bilgiler">
          <div className="flex items-center gap-3">
            <Avatar name={user.name} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{user.name}</p>
              <p className="truncate text-sm text-fg-3">{user.email}</p>
            </div>
            {user.emailVerified
              ? <Badge tone="ok" icon={MailCheck}>Doğrulandı</Badge>
              : <Badge tone="warn" icon={MailWarning}>Doğrulanmadı</Badge>}
          </div>
          <details className="group mt-4 border-t border-line pt-3">
            <summary className="cursor-pointer list-none text-[13px] font-medium text-fg-3 hover:text-fg [&::-webkit-details-marker]:hidden">E-posta adresini değiştir</summary>
            <ActionForm action={changeEmailAction} resetOnSuccess className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="newEmail">Yeni e-posta</label>
                <input className="input" id="newEmail" name="email" type="email" required maxLength={200} autoComplete="email" />
              </div>
              <div>
                <label className="label" htmlFor="emailPw">Şifreniz</label>
                <input className="input" id="emailPw" name="current" type="password" required maxLength={200} autoComplete="current-password" />
              </div>
              <p className="hint sm:col-span-2">Yeni adrese doğrulama bağlantısı, eski adrese bilgi e-postası gider. Girişte yeni adresi kullanırsınız.</p>
              <div className="sm:col-span-2"><SubmitButton className="btn btn-secondary btn-sm">Adresi değiştir</SubmitButton></div>
            </ActionForm>
          </details>
          {!user.emailVerified && (
            <ActionForm action={resendVerificationAction} className="mt-4 rounded-xl bg-warn-soft p-3.5">
              <p className="text-[13px] text-fg-2">
                E-posta adresiniz doğrulanmadı. Şifrenizi unutursanız sıfırlama bağlantısı bu adrese gider; adres yanlışsa hesabınıza geri dönemezsiniz.
              </p>
              <div className="mt-2.5"><SubmitButton className="btn btn-secondary btn-sm">Doğrulama e-postası gönder</SubmitButton></div>
            </ActionForm>
          )}
        </Section>

        {/* ---------------- Sifre ---------------- */}
        <Section icon={KeyRound} title="Şifre değiştir" description="Değiştirince bu cihaz dışındaki tüm oturumlar kapanır.">
          <ActionForm action={changePasswordAction} resetOnSuccess className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="current">Mevcut şifre</label>
              <input className="input" id="current" name="current" type="password" required maxLength={200} autoComplete="current-password" />
            </div>
            <div>
              <label className="label" htmlFor="password">Yeni şifre</label>
              <input className="input" id="password" name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
              <p className="hint">En az 10 karakter; harf ve rakam içermeli.</p>
            </div>
            <div>
              <label className="label" htmlFor="password2">Yeni şifre (tekrar)</label>
              <input className="input" id="password2" name="password2" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
            </div>
            <div className="sm:col-span-2"><SubmitButton>Şifreyi değiştir</SubmitButton></div>
          </ActionForm>
        </Section>

        {/* ---------------- Oturumlar ---------------- */}
        <Section
          icon={MonitorSmartphone}
          title="Açık oturumlar"
          description="Hesabınıza giriş yapılmış cihazlar. Tanımadığınız bir cihaz varsa kapatın ve şifrenizi değiştirin."
        >
          <ul className="-mx-4 -mt-1 divide-y divide-line sm:-mx-5">
            {list.map((s) => {
              const current = s.id === user.sessionId;
              return (
                <li key={s.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {deviceLabel(s.userAgent)}
                      {current && <Badge tone="ok">Bu cihaz</Badge>}
                    </p>
                    <p className="tabular truncate text-xs text-fg-3">Giriş: {fmt(s.createdAt)}{s.ip ? ` · ${s.ip}` : ""}</p>
                  </div>
                  {current ? (
                    <form action={logoutAction}>
                      <button type="submit" className="btn btn-ghost btn-sm"><LogOut className="size-3.5" />Çıkış yap</button>
                    </form>
                  ) : (
                    <ActionForm action={revokeSessionAction} quiet>
                      <input type="hidden" name="id" value={s.id} />
                      <button type="submit" className="btn btn-secondary btn-sm">Kapat</button>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
          {others > 0 && (
            <ActionForm action={revokeOtherSessionsAction} confirm="Bu cihaz dışındaki tüm oturumlar kapatılsın mı?" className="mt-3 border-t border-line pt-4">
              <SubmitButton className="btn btn-danger btn-sm">Diğer tüm cihazlardan çıkış yap ({others})</SubmitButton>
            </ActionForm>
          )}
        </Section>
      </div>
    </div>
  );
}
