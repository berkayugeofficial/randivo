import { legalInfo, TERMS_VERSION } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const dynamic = "force-dynamic"; // sirket bilgileri calisma anindaki ortam degiskenlerinden
export const metadata = { title: "Kullanım koşulları" };

/** Salonlar icin kullanim kosullari + veri isleme eki (sablon; hukukcu kontrolu onerilir) */
export default function TermsPage() {
  const l = legalInfo();
  return (
    <LegalPage title="Kullanım koşulları ve veri işleme eki">
      <p>Sürüm: {TERMS_VERSION}. Bu koşullar, {l.company} (&quot;Sağlayıcı&quot;) ile {l.brand} yazılımını kullanan salon
        (&quot;Salon&quot;) arasındadır. Salon hesabı oluşturarak bu koşulları kabul etmiş olursunuz.</p>

      <h2>1. Hizmet</h2>
      <p>
        Sağlayıcı; randevu takvimi, online randevu sayfası, SMS/WhatsApp hatırlatma, telefon asistanı ve raporlama
        özelliklerini içeren yazılımı internet üzerinden sunar. Hizmet sürekli geliştirilir; özellikler değişebilir.
      </p>

      <h2>2. Hesap ve güvenlik</h2>
      <ul>
        <li>Salon, hesap bilgilerinin doğruluğundan ve şifrelerinin gizliliğinden sorumludur.</li>
        <li>Salon hesabına eklediği çalışanların işlemlerinden sorumludur.</li>
        <li>Hesap güvenliğini tehdit eden bir durum fark ettiğinde Sağlayıcıya hemen bildirir.</li>
      </ul>

      <h2>3. Ücret ve ödeme</h2>
      <p>
        Hizmet bedeli ve ödeme dönemi Salon ile ayrıca kararlaştırılır. Ödemenin gecikmesi halinde Sağlayıcı, bildirimde
        bulunarak hesabı geçici olarak durdurabilir. Durdurma süresince veriler silinmez.
      </p>

      <h2>4. Kullanım kuralları</h2>
      <ul>
        <li>Hizmet sadece randevu ve müşteri iletişimi amacıyla kullanılır; toplu reklam/pazarlama mesajı gönderilemez.</li>
        <li>Salon, müşterilerinin verilerini hukuka uygun şekilde topladığından sorumludur.</li>
        <li>Sisteme zarar verecek, güvenliği aşmaya çalışacak kullanım yasaktır.</li>
      </ul>

      <h2>5. Veri işleme eki (KVKK)</h2>
      <ul>
        <li><strong>Roller:</strong> Salon, müşterilerinin verileri için <strong>veri sorumlusu</strong>; Sağlayıcı ise Salon adına
          çalışan <strong>veri işleyendir</strong>.</li>
        <li><strong>Talimat:</strong> Sağlayıcı müşteri verilerini sadece hizmetin sunulması için ve Salonun talimatıyla işler;
          kendi amaçları için kullanmaz, satmaz.</li>
        <li><strong>Güvenlik:</strong> Sağlayıcı; erişim kontrolü, şifreleme, salonlar arası veri ayrımı, kayıt tutma ve düzenli yedekleme
          dahil uygun teknik ve idari tedbirleri alır.</li>
        <li><strong>Alt işleyenler:</strong> Barındırma, SMS (Netgsm), e-posta ve varsa sesli yapay zeka hizmet sağlayıcıları kullanılır.</li>
        <li><strong>İhlal bildirimi:</strong> Bir veri ihlali fark edildiğinde Sağlayıcı Salonu gecikmeksizin bilgilendirir.</li>
        <li><strong>İlgili kişi talepleri:</strong> Sağlayıcı, müşterilerden gelen KVKK başvurularının yanıtlanmasında Salona yardımcı olur.</li>
        <li><strong>Sözleşme sonu:</strong> Salon verilerini Excel olarak indirebilir; hesap kapatılınca veriler kalıcı olarak silinir.</li>
        <li>Salon, online randevu sayfasında müşterilerini bilgilendirmek için <a href="/yasal/aydinlatma" className="underline">müşteri aydınlatma metnini</a> kullanır.</li>
      </ul>

      <h2>6. Sorumluluk</h2>
      <p>
        Sağlayıcı hizmetin kesintisiz çalışması için makul özeni gösterir; ancak SMS/e-posta sağlayıcıları, internet altyapısı
        gibi üçüncü taraflardan kaynaklanan kesintilerden ve dolaylı zararlardan sorumlu tutulamaz.
      </p>

      <h2>7. Fesih</h2>
      <p>Taraflar sözleşmeyi dilediği zaman sona erdirebilir. Kurallara aykırı kullanımda Sağlayıcı hesabı durdurabilir.</p>

      <h2>8. İletişim</h2>
      <p>{l.company} · {l.address} · {l.email}</p>
    </LegalPage>
  );
}
