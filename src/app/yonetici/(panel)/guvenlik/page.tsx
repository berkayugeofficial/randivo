import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-auth";
import { backupCodesLeft } from "@/lib/admin-mfa";
import { deviceLabel } from "@/lib/device";
import { env } from "@/lib/env";
import { parseAllowList } from "@/lib/ip-allow";
import { fmtDateTime } from "@/lib/platform";
import { clientIp } from "@/lib/request";
import { relative } from "@/lib/system-health";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { revokeAdminSessionAction, revokeOtherAdminSessionsAction } from "../../actions";
import { Dot, Pill } from "../parts";
import { RegenerateCodes } from "./regenerate-codes";

export const metadata = { title: "Güvenlik" };

const ACTIONS: Record<string, string> = {
  "login.ok": "Giriş yapıldı",
  "login.fail": "Hatalı giriş denemesi",
  "mfa.enable": "İki adımlı giriş kuruldu",
  "mfa.backup_codes": "Yeni yedek kodlar oluşturuldu",
  "mfa.backup_used": "Yedek kodla giriş yapıldı",
  "session.revoke": "Bir oturum kapatıldı",
  "session.revoke_others": "Diğer oturumlar kapatıldı",
  "tenant.active": "Salon onaylandı / açıldı",
  "tenant.suspended": "Salon askıya alındı",
  "invite.create": "Davet linki oluşturuldu",
  "invite.revoke": "Davet iptal edildi",
  "log.resolve": "Hata çözüldü olarak işaretlendi",
  "owner.reset_link": "Salon sahibine şifre sıfırlama linki",
  "tenant.paid_until": "Abonelik tarihi güncellendi",
  "tenant.delete": "Salon kalıcı olarak silindi",
};

type Sess = { id: string; ip: string | null; user_agent: string | null; created_at: string | Date; last_seen_at: string | Date };
type Audit = { created_at: string | Date; action: string; meta: Record<string, unknown>; admin_name: string | null; tenant_name: string | null };

export default async function AdminSecurity() {
  const admin = await requireAdmin();
  const [sessions, audit, left, ip] = await Promise.all([
    db.execute<Sess>(sql`select * from admin_sessions_list(${admin.adminId}::uuid)`),
    db.execute<Audit>(sql`select * from admin_audit_list(${40})`),
    backupCodesLeft(admin.adminId),
    clientIp(),
  ]);
  const allow = parseAllowList(env().ADMIN_ALLOWED_IPS);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Güvenlik</h1>
        <p className="mt-0.5 text-sm text-fg-3">Oturum 30 dakika işlem yapılmazsa, en geç 8 saatte kapanır. Her girişte e-postanıza bildirim gelir.</p>
      </div>

      <section className="card overflow-hidden">
        <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">Giriş koruması</h2>
        <ul className="divide-y divide-line">
          <li className="flex items-center gap-3 px-5 py-3.5">
            <Dot level="ok" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">İki adımlı giriş</p>
              <p className="text-[13px] text-fg-3">Açık · {left} yedek kod kaldı</p>
            </div>
          </li>
          <li className="flex items-start gap-3 px-5 py-3.5">
            <Dot level={allow.length ? "ok" : "off"} className="mt-1.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">IP kısıtı</p>
              <p className="text-[13px] text-fg-3">
                {allow.length
                  ? `Sadece şu adreslerden girilebilir: ${allow.join(", ")}`
                  : "Kapalı: panel her internet bağlantısından açılabilir. Sabit IP'niz varsa sunucuda ADMIN_ALLOWED_IPS ile açın."}
              </p>
              <p className="mt-0.5 text-[12px] text-fg-3">Şu anki IP'niz: <span className="font-mono">{ip}</span></p>
            </div>
          </li>
        </ul>
        <div className="border-t border-line px-5 py-4">
          <RegenerateCodes left={left} />
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">Açık oturumlar</h2>
          {sessions.length > 1 && (
            <ActionForm action={revokeOtherAdminSessionsAction} quiet confirm="Bu cihaz dışındaki tüm yönetici oturumları kapatılsın mı?">
              <SubmitButton className="btn btn-ghost btn-sm">Diğerlerini kapat</SubmitButton>
            </ActionForm>
          )}
        </div>
        <ul className="divide-y divide-line">
          {sessions.map((s) => {
            const current = s.id === admin.sessionId;
            return (
              <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">{deviceLabel(s.user_agent ?? "")}{current && <Pill tone="ok">Bu cihaz</Pill>}</p>
                  <p className="truncate text-[13px] text-fg-3">{s.ip ?? "-"} · giriş {fmtDateTime(new Date(s.created_at))} · son işlem {relative(new Date(s.last_seen_at))}</p>
                </div>
                {!current && (
                  <ActionForm action={revokeAdminSessionAction} quiet>
                    <input type="hidden" name="id" value={s.id} />
                    <button type="submit" className="btn btn-secondary btn-sm">Kapat</button>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">Son işlemler</h2>
        <ul className="divide-y divide-line">
          {audit.map((a, i) => {
            const fail = a.action === "login.fail";
            const ipMeta = typeof a.meta?.ip === "string" ? a.meta.ip : null;
            return (
              <li key={i} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                <Dot level={fail ? "warn" : "off"} />
                <span className="min-w-0 flex-1 truncate">
                  <span className={fail ? "font-medium text-warn" : "font-medium"}>{ACTIONS[a.action] ?? a.action}</span>
                  {(a.tenant_name ?? (typeof a.meta?.name === "string" ? a.meta.name : null)) && <span className="text-fg-3"> · {a.tenant_name ?? String(a.meta.name)}</span>}
                  {ipMeta && <span className="text-fg-3"> · {ipMeta}</span>}
                  {a.admin_name && <span className="text-fg-3"> · {a.admin_name}</span>}
                </span>
                <span className="tabular shrink-0 text-fg-3">{fmtDateTime(new Date(a.created_at))}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
