import "server-only";
import { env } from "./env";

export type Mail = { to: string; subject: string; text: string; html: string };

/**
 * E-posta gonderir. Saglayici: Resend HTTP API (ek paket gerektirmez).
 * RESEND_API_KEY tanimli degilse gelistirmede e-posta konsola yazilir; uretimde gonderilemez ve hata kaydedilir.
 * Baska saglayiciya (SMTP, Postmark, SES) gecmek icin sadece bu fonksiyonu degistirmek yeterli.
 * Hata firlatmaz; basariyi dondurur.
 */
export async function sendMail(m: Mail): Promise<boolean> {
  const e = env();
  if (!e.RESEND_API_KEY || !e.MAIL_FROM) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`\n[e-posta / gelistirme] Kime: ${m.to}\nKonu: ${m.subject}\n\n${m.text}\n`);
      return true;
    }
    console.error("e-posta gonderilemedi: RESEND_API_KEY / MAIL_FROM tanimli degil");
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: e.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("e-posta gonderilemedi", res.status, (await res.text().catch(() => "")).slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error("e-posta gonderilemedi", (err as Error).message);
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function verifyEmailMail(p: { to: string; name: string; link: string; hours: number }): Mail {
  const first = p.name.trim().split(/\s+/)[0] ?? p.name;
  const text =
    `Merhaba ${first},\n\nBerber Randevu hesabınızdaki e-posta adresini doğrulamak için bağlantıyı açın:\n\n` +
    `${p.link}\n\nBağlantı ${p.hours} saat geçerlidir. Doğrulanmış adres, şifrenizi unutursanız hesabınıza geri dönebilmeniz içindir.\n` +
    `Bu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz.`;
  const html = `<!doctype html><html lang="tr"><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#16171a;line-height:1.5">
<p>Merhaba ${esc(first)},</p>
<p>Berber Randevu hesabınızdaki e-posta adresini doğrulayın.</p>
<p><a href="${esc(p.link)}" style="display:inline-block;background:#16171a;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">E-postamı doğrula</a></p>
<p style="color:#5b5e66;font-size:14px">Bağlantı ${p.hours} saat geçerlidir. Doğrulanmış adres, şifrenizi unutursanız hesabınıza geri dönebilmeniz içindir.
Bu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz.</p>
</body></html>`;
  return { to: p.to, subject: "E-posta adresinizi doğrulayın", text, html };
}

export function passwordResetMail(p: { to: string; name: string; link: string; minutes: number }): Mail {
  const first = p.name.trim().split(/\s+/)[0] ?? p.name;
  const text =
    `Merhaba ${first},\n\nBerber Randevu hesabınız için şifre sıfırlama isteği aldık. Yeni şifre belirlemek için bağlantıyı açın:\n\n` +
    `${p.link}\n\nBağlantı ${p.minutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir.\n` +
    `Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz; şifreniz değişmez.`;
  const html = `<!doctype html><html lang="tr"><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#16171a;line-height:1.5">
<p>Merhaba ${esc(first)},</p>
<p>Berber Randevu hesabınız için şifre sıfırlama isteği aldık.</p>
<p><a href="${esc(p.link)}" style="display:inline-block;background:#16171a;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">Yeni şifre belirle</a></p>
<p style="color:#5b5e66;font-size:14px">Bağlantı ${p.minutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir.
Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz; şifreniz değişmez.</p>
</body></html>`;
  return { to: p.to, subject: "Şifre sıfırlama", text, html };
}
