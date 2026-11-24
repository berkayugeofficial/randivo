import { legalInfo } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const dynamic = "force-dynamic"; // sirket bilgileri calisma anindaki ortam degiskenlerinden
export const metadata = { title: "Müşteri aydınlatma metni" };

/** KVKK md. 10: randevu alan musterilere aydinlatma (sablon; hukukcu kontrolu onerilir) */
export default function ClarificationPage() {
  const l = legalInfo();
  return (
    <LegalPage title="Randevu alan müşteriler için aydınlatma metni">
      <p>
        Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında, {l.brand} üzerinden bir berber ya da kuaför
        salonundan randevu aldığınızda kişisel verilerinizin nasıl işlendiğini açıklar.
      </p>

      <h2>Veri sorumlusu kim?</h2>
      <p>
        Randevu aldığınız <strong>salon</strong>, sizin verilerinizin veri sorumlusudur. {l.brand} yazılımını sağlayan
        {" "}<strong>{l.company}</strong> ({l.address}) ise salon adına, salonun talimatıyla çalışan <strong>veri işleyendir</strong>.
      </p>

      <h2>Hangi verileri işliyoruz?</h2>
      <ul>
        <li>Adınız ve telefon numaranız</li>
        <li>Randevu bilgileri: tarih, saat, hizmet, berber, varsa notunuz</li>
        <li>Randevuya gelip gelmediğiniz, onay ve iptal kayıtları</li>
        <li>Telefon asistanıyla görüşürseniz arayan numara ve randevu için söyledikleriniz</li>
        <li>Güvenlik amacıyla bağlantı (IP) bilgisi ve işlem zamanı</li>
      </ul>

      <h2>Neden işliyoruz ve hukuki sebebi ne?</h2>
      <ul>
        <li>Randevunuzu oluşturmak, değiştirmek ve iptal etmek: sözleşmenin kurulması ve ifası (KVKK md. 5/2-c)</li>
        <li>Randevudan önce SMS veya WhatsApp ile hatırlatma göndermek: sözleşmenin ifası ve salonun meşru menfaati (md. 5/2-c, 5/2-f)</li>
        <li>Gerektiğinde sizinle iletişime geçmek (randevu değişikliği, salonun kapalı olması gibi): md. 5/2-c</li>
        <li>Kötüye kullanımı (sahte randevu, saldırı) önlemek ve kayıt tutmak: hukuki yükümlülük ve meşru menfaat (md. 5/2-ç, 5/2-f)</li>
      </ul>
      <p>Verileriniz reklam ya da pazarlama amacıyla kullanılmaz ve satılmaz.</p>

      <h2>Kimlere aktarılıyor?</h2>
      <ul>
        <li>Hatırlatma SMS&apos;i için yurt içindeki SMS hizmet sağlayıcısına (Netgsm): sadece telefon numarası ve mesaj metni</li>
        <li>Verilerin saklandığı barındırma (sunucu) hizmet sağlayıcısına</li>
        <li>Telefon asistanı kullanılıyorsa sesli yapay zeka hizmet sağlayıcısına (görüşme sırasında)</li>
        <li>Kanunen yetkili kamu kurumlarına, talep edilmesi halinde</li>
      </ul>
      <p>
        Hizmet sağlayıcılardan bazılarının sunucuları yurt dışında olabilir. Bu durumda aktarım KVKK md. 9&apos;daki şartlara
        uygun olarak yapılır.
      </p>

      <h2>Ne kadar süre saklanıyor?</h2>
      <p>
        Randevu kayıtları, salonun hizmet ilişkisi süresince ve ilgili mevzuattaki zamanaşımı süreleri boyunca saklanır.
        Salon sizi müşteri listesinden sildiğinde adınız ve numaranız kalıcı olarak silinir ya da anonimleştirilir.
      </p>

      <h2>Haklarınız</h2>
      <p>KVKK md. 11 uyarınca; verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltilmesini ya da silinmesini isteme,
        aktarıldığı kişileri öğrenme, itiraz etme ve zararın giderilmesini talep etme haklarınız vardır.</p>
      <p>
        Başvurunuzu öncelikle randevu aldığınız salona yapabilirsiniz. Salona ulaşamazsanız <strong>{l.email}</strong> adresine
        yazabilirsiniz; talebiniz salonla birlikte en geç 30 gün içinde yanıtlanır.
      </p>
      <p>Hatırlatma mesajı almak istemiyorsanız salona bildirmeniz yeterlidir; size bir daha hatırlatma gönderilmez.</p>
    </LegalPage>
  );
}
