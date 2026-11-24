import { legalInfo } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const dynamic = "force-dynamic"; // sirket bilgileri calisma anindaki ortam degiskenlerinden
export const metadata = { title: "Gizlilik politikası" };

/** Salon kullanicilari (panel) icin gizlilik politikasi ve cerez bilgisi (sablon) */
export default function PrivacyPage() {
  const l = legalInfo();
  return (
    <LegalPage title="Gizlilik politikası">
      <p>
        Bu politika, {l.brand} yazılımını kullanan salon sahipleri ve çalışanlarının kişisel verilerinin {l.company} ({l.address},
        MERSİS: {l.mersis}) tarafından nasıl işlendiğini açıklar. Salonların müşterilerine ait veriler için
        {" "}<a href="/yasal/aydinlatma" className="underline">müşteri aydınlatma metnine</a> bakın.
      </p>

      <h2>Hesap verileri</h2>
      <ul>
        <li>Ad, soyad, e-posta adresi ve şifre (şifreler geri döndürülemez biçimde, Argon2id ile saklanır; biz de göremeyiz)</li>
        <li>Salon bilgileri: salon adı, adres, telefon, çalışma saatleri, hizmetler</li>
        <li>Güvenlik kayıtları: giriş zamanı, IP adresi, tarayıcı/cihaz bilgisi, yapılan önemli işlemler</li>
      </ul>
      <p>
        Bu veriler hizmetin sunulması (KVKK md. 5/2-c), güvenliğin sağlanması ve yasal yükümlülükler (md. 5/2-ç, 5/2-f)
        için işlenir.
      </p>

      <h2>Güvenlik önlemleri</h2>
      <ul>
        <li>Her salonun verisi veritabanı seviyesinde birbirinden ayrı tutulur; bir salon başka salonun verisini göremez.</li>
        <li>Bağlantılar şifrelidir (HTTPS). Hassas anahtarlar şifreli saklanır.</li>
        <li>Hatalı giriş denemelerinde hesap geçici olarak kilitlenir; oturumlar Hesabım sayfasından kapatılabilir.</li>
        <li>Veritabanının düzenli yedeği alınır.</li>
      </ul>

      <h2>Çerezler</h2>
      <p>
        Sadece <strong>zorunlu çerez</strong> kullanılır: giriş yaptığınızı hatırlayan oturum çerezi. Reklam, analiz ya da takip
        çerezi kullanılmaz; bu nedenle çerez onayı istenmez. Bot koruması için Cloudflare Turnstile kullanılıyorsa, yalnızca
        formun bir insan tarafından gönderildiğini doğrulamak amacıyla çalışır.
      </p>

      <h2>Aktarım</h2>
      <p>
        Veriler; barındırma, e-posta gönderimi (şifre sıfırlama, doğrulama) ve SMS gönderimi için hizmet sağlayıcılarla, sadece
        gerektiği kadar paylaşılır. Bu sağlayıcılardan bazılarının sunucuları yurt dışında olabilir.
      </p>

      <h2>Saklama ve silme</h2>
      <p>
        Hesap verileri hizmet sözleşmesi süresince saklanır. Hesap kapatıldığında salona ait tüm veriler, yasal saklama
        yükümlülükleri saklı kalmak kaydıyla kalıcı olarak silinir. Salon, verilerinin bir kopyasını Yönetim sayfasından Excel
        olarak indirebilir.
      </p>

      <h2>Haklarınız ve iletişim</h2>
      <p>KVKK md. 11&apos;deki haklarınız için <strong>{l.email}</strong> adresine yazabilirsiniz.</p>
    </LegalPage>
  );
}
