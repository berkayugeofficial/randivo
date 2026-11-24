import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { env } from "./env";
import { noticeMail, sendMail } from "./mail";

async function adminEmails() {
  return db.execute<{ email: string; name: string }>(sql`select * from platform_admin_emails()`);
}

/** Ilk kez gorulen kritik hata: tum yoneticilere e-posta */
export async function notifyAdminsCritical(p: { code: string; title: string; message: string }) {
  const link = `${env().APP_ORIGIN}/yonetici/hatalar`;
  for (const a of await adminEmails()) {
    await sendMail(noticeMail({
      to: a.email,
      name: a.name,
      subject: `Kritik hata: ${p.title}`,
      paragraphs: [
        `Berber Randevu'da kritik bir hata görüldü: ${p.title}.`,
        `Mesaj: ${p.message}`,
        "Çözüm adımları yönetici panelinde, Hatalar sayfasında.",
      ],
      button: { label: "Hatalara git", link },
    }));
  }
}

/** Davetle yeni salon acildi: onay bekliyor */
export async function notifyAdminsNewSalon(p: { salonName: string; ownerName: string }) {
  const link = `${env().APP_ORIGIN}/yonetici/salonlar`;
  for (const a of await adminEmails()) {
    await sendMail(noticeMail({
      to: a.email,
      name: a.name,
      subject: `Yeni salon onay bekliyor: ${p.salonName}`,
      paragraphs: [`${p.ownerName}, "${p.salonName}" salonunu davet linkiyle oluşturdu.`, "Salon sen onaylayana kadar kullanılamaz."],
      button: { label: "Salonları aç", link },
    }));
  }
}

/** Salon sahibine durum degisikligi */
export async function notifyOwnerStatus(p: { to: string; name: string; salonName: string; status: "active" | "suspended"; reactivated: boolean; note?: string | null }) {
  const origin = env().APP_ORIGIN;
  const mail =
    p.status === "active"
      ? noticeMail({
          to: p.to,
          name: p.name,
          subject: p.reactivated ? `${p.salonName} yeniden açıldı` : `${p.salonName} onaylandı`,
          paragraphs: [
            p.reactivated
              ? `"${p.salonName}" salonunuz yeniden açıldı. Paneliniz ve online randevu sayfanız tekrar çalışıyor.`
              : `"${p.salonName}" salonunuz onaylandı. Artık panelinizi kullanabilir, randevu almaya başlayabilirsiniz.`,
          ],
          button: { label: "Panele git", link: `${origin}/panel` },
        })
      : noticeMail({
          to: p.to,
          name: p.name,
          subject: `${p.salonName} geçici olarak durduruldu`,
          paragraphs: [
            `"${p.salonName}" salonunuzun hesabı geçici olarak durduruldu. Bu sürede online randevu ve hatırlatmalar çalışmaz.`,
            ...(p.note ? [`Not: ${p.note}`] : []),
            "Bilgi almak için bizimle iletişime geçebilirsiniz.",
          ],
        });
  await sendMail(mail);
}

/** Yonetici paneline yeni giris: yoneticinin kendisine e-posta (tanimadigi giris varsa hemen fark etsin) */
export async function notifyAdminLogin(p: { to: string; name: string; device: string; ip: string }) {
  const when = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date());
  await sendMail(noticeMail({
    to: p.to,
    name: p.name,
    subject: "Yönetici paneline giriş yapıldı",
    paragraphs: [
      `Yazılım Yönetimi paneline giriş yapıldı: ${when}.`,
      `Cihaz: ${p.device} · IP: ${p.ip}`,
      "Bu giriş size ait değilse hemen panelde Güvenlik sayfasından tüm oturumları kapatın ve sunucuda şifrenizi yenileyin (npm run admin:create).",
    ],
    button: { label: "Güvenlik sayfası", link: `${env().APP_ORIGIN}/yonetici/guvenlik` },
  }));
}
