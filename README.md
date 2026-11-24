# Randivo

Berber salonları için çok kiracılı (multi-tenant) randevu sistemi. Telefondan uygulama gibi kullanılır (PWA),
yeni randevular berberin telefonuna anlık bildirim olarak gider, sanal numarayı arayan müşterilerle bir
sesli AI asistanı konuşup boş saatlere randevu verebilir.

## Teknolojiler

| Katman | Seçim |
|---|---|
| Uygulama | Next.js 16 (App Router, Server Actions, Turbopack), React 19, TypeScript (strict) |
| Arayüz | Tailwind CSS 4, mobil öncelikli, PWA (ana ekrana eklenebilir) |
| Veritabanı | PostgreSQL 17 + Drizzle ORM; Supabase/Neon gibi yönetilen Postgres'e taşınabilir |
| Çok kiracılık | Her tabloda `tenant_id` + Row Level Security (veritabanı seviyesinde izolasyon) |
| Canlı güncelleme | Postgres `LISTEN/NOTIFY` → Server-Sent Events |
| Bildirim | Web Push (VAPID), service worker |
| Sesli AI | Platformdan bağımsız araç API'si (Vapi ve genel biçim). Bkz. [docs/sesli-asistan.md](docs/sesli-asistan.md) |
| Test | Vitest (birim + gerçek veritabanında güvenlik testleri) |

## Kurulum (yerel)

Gereksinimler: Node.js 22+, Docker.

```bash
npm install
npm run setup        # .env.local dosyasını rastgele şifreler ve VAPID anahtarlarıyla oluşturur
npm run db:up        # Postgres'i Docker'da başlatır (127.0.0.1:5440)
npm run db:migrate   # şema, RLS politikaları, kısıtlı app_user rolü
npm run dev          # http://localhost:3000
```

Önce kendinize yazılım yöneticisi hesabı açın: `npm run admin:create -- --email sen@ornek.com --name "Ad Soyad"` (şifre ekranda görünmeden sorulur).
`/yonetici` → **Davetler**'den bir davet linki oluşturup açın, salonu kurun ve **Salonlar**'dan onaylayın. Ardından salon panelinde **Yönetim** sayfasından hizmetleri, sanal numarayı ve
çalışma saatlerini girin. Sağ üstteki 🔔 ile o cihazda bildirimleri açın (iPhone'da önce
Safari → Paylaş → **Ana Ekrana Ekle**, sonra uygulamayı ana ekrandan açıp bildirime izin verin).

Testler: `npm test` (veritabanı çalışıyor olmalı; GitHub'a gönderilince `.github/workflows/ci.yml` bunları kendiliğinden çalıştırır; testlerin açtığı @test.local salonları test öncesi ve sonrası otomatik silinir). Tip kontrolü: `npm run typecheck`.
Hatırlatma zamanlayıcısı (yerelde): `npm run reminders`. Mevcut kurulumda eksik gizli anahtarları eklemek için `npm run setup` yeterlidir.
Demo verisi (son 30 günün örnek randevuları, sadece yerel): `npm run db:seed -- <salon-kisa-adi>`.

## Özellikler

- **Takvim**: haftalık gün şeridi, berber bazında sütunlar, tamamlandı / gelmedi / iptal / geri al, tek dokunuşla müşteriyi arama.
- **Kazanç** (sadece sahip): günlük kazanç, geçen haftanın aynı gününe göre değişim, beklenen ve gün sonu tahmini, bu ay toplamı, ortalama fiş, 7/14/30 günlük kazanç grafiği (tablo görünümüyle), hizmet ve berber dağılımı. Fiyat randevu anında kaydedilir; sonradan fiyat değişse de geçmiş raporlar bozulmaz.
- **Yeni randevu**: hizmet + berber (veya "fark etmez") + tarih seçilince boş saatler gelir; istenirse çalışma saati dışı elle giriş.
- **Müşteriler**: ad/telefon arama, ziyaret ve "gelmedi" sayısı, müşteri detay sayfası (not, randevu geçmişi), elle ekleme/düzenleme, KVKK silme (geçmişi olan kayıt anonimleştirilir). Müşteri kaydı telefon numarasına göre otomatik oluşur.
- **Müşteri içe aktarma** (sadece sahip): Excel (.xlsx .xls .xlsb), CSV/TSV/TXT (UTF-8 ve Windows-1254), LibreOffice (.ods), Numbers, telefon rehberi (.vcf: iPhone, Android, Google), JSON veya yapıştırılan metin. Sütunlar otomatik bulunur, önizlemede tek tek seçilir; dosya tarayıcıda okunur, sunucuya sadece seçilen isim ve numaralar gider. Kayıtlı numaradan arayan müşteri takvimde kayıtlı adıyla görünür, sesli asistan onu adıyla karşılar; farklı bir isimle alınan randevuda söylenen isim nota eklenir.
- **Yönetim** (sadece sahip): salon adı, sanal numara, randevu aralığı, hizmetler ve fiyatlar, berberler ve haftalık çalışma saatleri, kapalı günler/izinler, sesli asistan API anahtarı, panel hesapları (sahip/çalışan).
- **Sesli asistan araçları**: salon bilgisi, boş saat sorgusu (dolu günde en yakın günü önerir), randevu oluşturma, kendi randevularını listeleme ve iptal.
- **SMS hatırlatma** (otomatik): randevudan 2–48 saat önce, ayarlanan saatler arasında müşteriye tek parça kısa bir SMS gider: "Ali, yarın 14:30 Usta Kuaför randevunuz var. Onay/iptal: <bağlantı>". Müşteri bağlantıdan "Geleceğim" diyebilir (takvimde "Onayladı" görünür) veya iptal edebilir. Sağlayıcı Netgsm (`NETGSM_USERNAME`, `NETGSM_PASSWORD`, `NETGSM_HEADER`); `SMS_DRY_RUN=1` iken SMS gönderilmez, sadece loglanır. Salon başına aylık SMS sınırı vardır (varsayılan 300, `tenants.sms_monthly_limit`). Geçici hatada 5/15/45 dk sonra tekrar denenir, kalıcı hatada denenmez; durumu belirsiz kalan SMS iki kez gitmesin diye tekrar gönderilmez.
- **WhatsApp hatırlatma** (ücretsiz, elle): panelde **Hatırlat** sayfası seçilen günün randevularını listeler; her biri için müşteri bağlantılı hazır mesajla WhatsApp açılır ve randevu "WhatsApp gönderildi" olarak işaretlenir. WhatsApp'la hatırlatılan veya müşterinin onayladığı randevuya ayrıca SMS gitmez.
- **Müşteri randevu bağlantısı**: SMS ve WhatsApp'taki `/r/<token>` bağlantısı imzalıdır (randevu kimliği + HMAC, `LINK_SECRET`); saklanmaz, tahmin edilemez, değiştirilirse çalışmaz. Sayfada müşterinin adı/telefonu gösterilmez.
- **Yapay zeka hatırlatma aramaları — devre dışı**: maliyet nedeniyle kapalı; kod ve salon ayarları duruyor. Sunucuda `VOICE_REMINDERS_ENABLED=1` ile yeniden açılır. Müşterinin salonu aradığında konuşan sesli asistan bundan etkilenmez.
- **Hatırlatma aramaları** (açıldığında): randevudan 2–48 saat önce yapay zeka müşteriyi arar; onay, iptal, başka saate alma ve "beni aramayın" desteklenir. Durum takvimde rozet olarak görünür, "AI ile hatırlat" ile tek randevu için hemen aranabilir. Platform API anahtarı AES-256-GCM ile şifreli saklanır. Ayrıntılar: [docs/sesli-asistan.md](docs/sesli-asistan.md).
  - *Güvenilirlik*: müşteri açmazsa 45 dk sonra bir kez daha aranır. Platforma ulaşılamazsa (ağ, 429, 5xx) arama 5–60 dk arayla en fazla 5 kez tekrarlanır; bu tekrarlar deneme hakkından düşmez. Kalıcı hatada (yanlış anahtar, 4xx) boşuna tekrar denenmez. Arama sonu raporu 30 dk gelmezse arama "ulaşılamadı" sayılır. Sonunda ulaşılamayan müşteri için salona bir kez push bildirimi gider.
  - *İzleme*: zamanlayıcının her çalışması kaydedilir. Yönetim → Hatırlatma bölümü zamanlayıcı 15 dk çalışmazsa uyarı gösterir. `GET /api/health` uptime servisleri içindir: veritabanı kapalıysa ya da hatırlatması açık salon varken zamanlayıcı durmuşsa 503 döner.
- **Online randevu sayfası**: `/s/<salon-kisa-adi>` adresinde müşteri giriş yapmadan hizmet, berber ve boş saat seçip randevu alır (Yönetim → Online randevu ile açılır; en az kaç saat önceden ve kaç gün ileriye alınabileceği ayarlanır). Randevudan sonra müşteriye gizli bir bağlantı (`/randevum/<token>`) verilir; müşteri randevusunu buradan görür ve başlangıçtan 1 saat öncesine kadar iptal edebilir veya aynı berberde başka bir saate alabilir (SMS/WhatsApp bağlantısıyla gelen müşteri de). Sayfada salonun adresi, "Yol tarifi" düğmesi ve berberlerin çalışma saatlerinden hesaplanan açık saatler gösterilir (Yönetim → Salon bilgileri). Online randevular takvimde "Online" olarak görünür, salona bildirim gider. Kötüye kullanıma karşı IP ve numara başına limit, numara başına en fazla 3 bekleyen randevu, bot tuzağı alanı ve KVKK onay kutusu vardır. Telefon numarası SMS ile doğrulanmaz.
- **Hesabım** (`/panel/hesap`, menüde adınıza tıklayın): mevcut şifreyle şifre değiştirme (değişince diğer cihazlardaki oturumlar kapanır), açık oturumların listesi (cihaz, giriş zamanı, IP), tek oturumu veya "diğer tüm cihazları" kapatma.
- **E-posta doğrulama**: kayıtta ve ekip hesabı açılınca kullanıcıya 24 saat geçerli, tek kullanımlık doğrulama bağlantısı gider (`/eposta-dogrula/<token>`). Doğrulanmamış hesaplarda panelde uyarı çıkar; Hesabım'dan bağlantı yeniden istenebilir. Bu özellikten önce açılmış hesaplar doğrulanmış sayılır.
- **Şifre sıfırlama**: giriş sayfasındaki "Şifremi unuttum" ile e-postaya 30 dk geçerli, tek kullanımlık bağlantı gider. Şifre değişince hesap kilidi kalkar ve tüm oturumlar kapanır. E-posta için `RESEND_API_KEY` ve `MAIL_FROM` tanımlayın; tanımlı değilse geliştirmede e-posta sunucu konsoluna yazılır.
- **Takvim**: randevular tek satırda görünür, dokununca işlemler açılır. Her randevuda tek durum etiketi vardır (Geleceğim dedi, SMS gitti, WhatsApp gitti, SMS gitmedi, Ulaşılamadı, Saati geldi, Bekliyor). "Tamamlandı" randevudan 30 dk önce, "Gelmedi" saati gelince görünür; bugünün saati gelmiş randevuları açık gelir. **Saati değiştir** ile randevu başka gün/saate veya berbere taşınır (hizmet aynı kalır); hatırlatma yeni saat için sıfırlanır.
- **WhatsApp**: takvim, müşteri listesi ve müşteri sayfasında hazır mesajlı WhatsApp düğmesi (hatırlatma veya selamlama).
- **Bildirim**: panelden veya telefondan oluşturulan/iptal edilen randevular salonun tüm kayıtlı cihazlarına push olarak gider.
- **Yazılım yönetici paneli** (`/yonetici`, salon hesaplarından ayrı giriş): 
  - *Davetler*: yeni salon sadece buradan üretilen tek kullanımlık, süreli linkle (`/kayit/<jeton>`) açılır; link kopyalanır ya da WhatsApp'la gönderilir, kullanılmamışsa iptal edilebilir.
  - *Salonlar*: davetle açılan salon **onay bekler** (panel kilitli, online sayfa kapalı); onaylayınca sahibine e-posta gider. Salon askıya alınabilir (panel, online sayfa, telefon asistanı ve SMS hatırlatma durur) ve yeniden açılabilir. Her salon için çalışıyor / kısmen sorunlu / çalışmıyor durumu: sadece işi bozan şeylere bakılır (berber, hizmet ya da çalışma saati yok; SMS'ler gitmiyor; açık hata var). Filtre: Tümü, Sorunlu, Onay bekleyen, Askıda.
  - *Genel bakış*: tek bir "sorunlar" listesi (sistem bileşenleri, sistem geneli hatalar ve çalışmayan salonlar; her biri ilgili sayfaya gider), onay bekleyenler ve sistem bileşenlerinin durumu.
  - *Destek*: e-posta ulaşmazsa salon sahibine 1 saat geçerli şifre sıfırlama linki üretilip WhatsApp'tan gönderilebilir.
  - *Hatalar*: sadece bir şeyin çalışmasını engelleyen hatalar kaydedilir: SMS'in kalıcı olarak gitmemesi (tekrar denemeler bittikten sonra), e-postanın gitmemesi, zamanlayıcının çökmesi, telefon asistanı ve online randevu işlemlerinin başarısız olması, panelde beklenmeyen hata, yakalanmamış sunucu hatası, canlı takvimin başlamaması. Tek bildirim, geçersiz müşteri numarası, yanlış şifre denemesi gibi sistemi bozmayan durumlar kaydedilmez. Aynı hata tek satırda toplanır (sayaç), her biri için etkisi ve adım adım çözümü gösterilir; "Çözüldü" denebilir. İlk kez görülen kritik hata yöneticilere e-postayla bildirilir. Kayıtlarda e-posta, telefon ve anahtar benzeri değerler temizlenir.
- **KVKK metinleri**: `/yasal/aydinlatma` (randevu alan müşteriler), `/yasal/gizlilik` (salon kullanıcıları, çerezler), `/yasal/kosullar` (kullanım koşulları + veri işleme eki). Şirket bilgileri `LEGAL_COMPANY_NAME`, `LEGAL_ADDRESS`, `LEGAL_EMAIL`, `LEGAL_MERSIS` ile girilir (girilmezse köşeli parantezli yer tutucu görünür ve yönetici panelinde uyarı çıkar). Online randevudaki onay kutusu aydınlatma metnine bağlanır; giriş, kayıt, online randevu ve müşteri randevu sayfalarının altında yasal bağlantılar vardır. Salon kaydında koşul onayı zorunludur; hangi sürümün ne zaman kabul edildiği saklanır. **Metinler şablondur; yayına almadan önce bir hukukçuya kontrol ettirin.**
- **Bot koruması** (Cloudflare Turnstile, ücretsiz): online randevu, giriş, kayıt, şifremi unuttum ve yönetici girişi formlarında. `NEXT_PUBLIC_TURNSTILE_SITE_KEY` ve `TURNSTILE_SECRET_KEY` girilince açılır; girilmezse kapalıdır (üretimde yönetici panelinde uyarı). Cloudflare'a ulaşılamazsa form engellenmez, hata kaydedilir.
- **Yedekleme**: `npm run db:backup` sıkıştırılmış SQL yedeği alır (`backups/`, son 14 tanesi saklanır; `BACKUP_DIR`, `BACKUP_KEEP`). Windows'ta `powershell -ExecutionPolicy Bypass -File scripts\install-backup-task.ps1` her gün 03:00'te çalışan görevi kurar (bilgisayar kapalıysa açılınca çalışır; çıktı `backups/yedek.log`). Linux sunucuda: `0 3 * * * cd /uygulama && npm run db:backup`. Son başarılı yedek yönetici panelinde görünür; 26 saati geçerse uyarı çıkar. Geri yükleme: `gunzip -c backups/<dosya>.sql.gz | psql "$DATABASE_URL_ADMIN"` (önce boş bir veritabanında deneyin).
- **Verilerim** (Yönetim, sadece sahip): müşteri ve randevuların tamamı Excel olarak indirilir (KVKK veri taşınabilirliği). Excel formül enjeksiyonuna karşı korumalıdır; her indirme denetim kaydına yazılır.
- **E-posta değiştirme** (Hesabım): mevcut şifre sorulur; yeni adrese doğrulama bağlantısı, eski adrese bilgi e-postası gider.
- **Abonelik takibi** (yönetici paneli): salon başına "şu tarihe kadar ödendi" (+1 ay / +1 yıl / tarih). Bitişe 7 gün kala ve gecikince salon sahibine panelde uyarı çıkar; gecikenler genel bakışta listelenir. Askıya alma yöneticinin kararıdır (otomatik değildir). Salon başına bu ayki SMS sayısı görünür.
- **Kalıcı silme** (yönetici paneli, KVKK silme talebi): sadece askıdaki salon, kısa adı yazılarak; tüm verileriyle silinir.
- Kartla ödeme (iyzico/PayTR) henüz yoktur; ödeme elle takip edilir.

## Güvenlik

| Tehdit | Önlem |
|---|---|
| Salonlar arası veri sızıntısı | PostgreSQL RLS (`FORCE`), uygulama `BYPASSRLS` yetkisi olmayan `app_user` rolüyle bağlanır; kiracı kimliği transaction'a özel ayarlanır; bileşik yabancı anahtarlar başka salonun berberine/hizmetine randevu yazmayı engeller. Testlerle doğrulanır. |
| Çift randevu / yarış durumu | `EXCLUDE USING gist` kısıtı: aynı berberin aktif randevuları çakışamaz. |
| Kaba kuvvet / brute force | IP ve e-posta başına giriş limiti, 10 hatalı denemede 15 dk hesap kilidi, kayıt limiti. |
| Rate limit / kötüye kullanım | Veritabanı tabanlı sabit pencere (çoklu sunucuda paylaşılır): panel işlemleri, sesli API (IP ve salon başına), arayan numara başına randevu limiti. |
| Şifre ele geçirme | Argon2id (OWASP parametreleri); kullanıcı yoksa da aynı sürede yanıt (kullanıcı tahmini zorlaşır). |
| Oturum çalma | 256 bit rastgele token, veritabanında sadece SHA-256 özeti; `httpOnly`, `Secure`, `SameSite=Lax`, üretimde `__Host-` önekli çerez. |
| XSS | Her istekte nonce'lu katı CSP (`strict-dynamic`), React'in otomatik kaçışı, `object-src 'none'`. |
| CSRF | Server Actions'ın Origin/Host kontrolü; çerezli API'lerde Origin doğrulaması. |
| Clickjacking | `X-Frame-Options: DENY`, `frame-ancestors 'none'`. |
| SQL injection | Parametreli sorgular (Drizzle / postgres.js); LIKE aramalarında özel karakter kaçışı. |
| Geçersiz/kötü niyetli girdi | Tüm girdiler sunucuda zod ile doğrulanır; veritabanında CHECK kısıtları; istek gövdesi boyut sınırı. |
| Sesli API kötüye kullanımı | Salon başına iptal edilebilir 256 bit API anahtarı (özeti saklanır); iptal/listeleme sadece arayan numaraya ait randevularda. |
| Denetim | Değiştirilemez `audit_logs` (uygulama rolü sadece ekleyip okuyabilir); loglarda telefon numaraları maskelenir. |
| IP sahteciliği | Rate limit için `X-Forwarded-For`'un istemcinin yazabildiği ilk değerine güvenilmez; `CLIENT_IP_HEADER`, `x-real-ip` ya da son proxy'nin eklediği değer kullanılır. |
| SSRF | Push abonelik adresi sadece bilinen tarayıcı push servisleri olabilir (FCM, Mozilla, Apple, WNS); bildirim tıklaması yalnızca kendi sitemize yönlenir. |
| İş kuralları | "Tamamlandı/Gelmedi" sunucuda da saat kuralına bağlı; müşteri bir randevunun saatini günde en fazla 3 kez değiştirebilir; telefon asistanı geçmiş tarihe ve 1 haftadan (bugün + 7 gün) ileriye randevu vermez, geçmiş randevuyu onaylayıp iptal edemez. |
| Yönetici paneli | Salon kullanıcılarından ayrı hesap ve oturum (`SameSite=Strict`, üretimde `__Host-` çerez). **Zorunlu iki adımlı giriş** (Google/Microsoft Authenticator; gizli anahtar AES-256-GCM ile şifreli, aynı kod iki kez kabul edilmez) ve tek kullanımlık 10 yedek kod. Şifre sonrası sadece kod ekranına erişen 10 dk'lık yarım oturum; kod sonrası yenilenen jetonla tam oturum (30 dk hareketsizlikte, en geç 8 saatte kapanır). Her girişte yöneticiye e-posta. İsteğe bağlı IP kısıtı (`ADMIN_ALLOWED_IPS`, IPv4 CIDR destekli; izinsiz IP'ye panel 404 döner). 5 hatalı denemede 15 dk kilit, IP/e-posta/kod başına limit; yönetici hesabı sadece sunucuda komutla açılır (`npm run admin:create`, kayıp telefonda `--reset-2fa`). Güvenlik sayfasında açık oturumlar, son işlemler ve yedek kod yenileme. Salon kendi onay durumunu değiştiremez (veritabanı tetikleyicisi). Platform tabloları uygulama rolüne kapalı, sadece fonksiyonlarla erişilir; tüm yönetici işlemleri `platform_audit`'e yazılır. |
| Diğer | HSTS (üretim), `nosniff`, sıkı `Permissions-Policy`, `poweredByHeader` kapalı, hata mesajlarında iç detay yok, sağlık ucunda iş verisi yok. Tünel (geliştirme) izinleri üretimde kapalı. |

### Üretime çıkmadan önce

- HTTPS zorunlu (Vercel, Cloudflare veya nginx arkasında). `APP_ORIGIN`'i gerçek alan adıyla güncelleyin.
- Uygulamayı güvenilir bir ters proxy arkasında çalıştırın ve istemci IP'sinin hangi başlıkta geldiğini `CLIENT_IP_HEADER` ile belirtin (Cloudflare: `cf-connecting-ip`; Vercel/nginx: `x-real-ip`). IP tabanlı limitler buna dayanır.
- `.env.local` içeriğini platformun gizli değişken yöneticisine taşıyın; asla commit etmeyin.
- Otomatik veritabanı yedeklemesi ve geri dönüş testi.
- Bağımlılık taraması (`npm audit`, Dependabot) ve canlıya çıkmadan önce bağımsız sızma testi (pentest).
- KVKK: aydınlatma metni, veri saklama süreleri, sesli AI platformunun kayıt/transkript ayarları.
- `housekeeping()` veritabanı fonksiyonunu günlük çalıştırın (eski rate limit kayıtları, süresi dolmuş oturumlar ve şifre sıfırlama kayıtları). Hatırlatma zamanlayıcısı bunu her çalışmada zaten çağırır.
- Şifre sıfırlama e-postaları için `RESEND_API_KEY` ve `MAIL_FROM` (doğrulanmış alan adından) tanımlayın; aksi halde üretimde e-posta gönderilemez.
- `/api/health` adresini bir uptime servisine (UptimeRobot, Better Stack vb.) ekleyin; zamanlayıcı durursa haberiniz olsun.

## Proje yapısı

```
db/migrations/        SQL şema, RLS politikaları, SECURITY DEFINER fonksiyonlar
src/proxy.ts          CSP nonce + panel yönlendirmesi
src/db/               Drizzle şema ve withTenant() bağlantısı
src/lib/              auth, booking, availability, voice, push, rate-limit, time, phone
src/app/panel/        takvim, yeni randevu, müşteriler, yönetim
src/app/api/          events (SSE), push/subscribe, voice/tools
tests/                birim ve veritabanı güvenlik testleri
docs/sesli-asistan.md sesli AI kurulum rehberi, araç tanımları ve sistem talimatı
```

## Bu bilgisayardan canlı yayın (Cloudflare Tunnel)

Sunucu kiralanana kadar uygulama bu bilgisayardan `randivo.tr` adresinde yayınlanır. Geliştirme klasöründen ayrı bir
klasör (`C:\Randivo`) ve ayrı bir veritabanı (port 5441) kullanılır; geliştirme verisi canlıya karışmaz.

- Yayınlamak / güncellemek: `powershell -ExecutionPolicy Bypass -File scripts\deploy-local.ps1` (kopyalar, migration, derleme, yeniden başlatma).
- Canlı ayarlar: `C:\Randivo\.env.local` (Turnstile anahtarları burada; değiştirince deploy'u tekrar çalıştırın).
- Oturum açılınca "Randivo - Canli" görevi veritabanını, uygulamayı (127.0.0.1:3200), hatırlatma zamanlayıcısını ve tüneli başlatır; kapanan parçayı yeniden açar. Loglar: `C:\Randivo\logs`.
- Bilgisayar uykuya geçmemeli ve Docker Desktop oturum açılınca başlamalı.
- Yedek: "Randivo - Gunluk Yedek" görevi (`C:\Randivo` içinden kurulur, `scripts\install-backup-task.ps1`) her gece canlı veritabanını `C:\Randivo\backups` klasörüne alır; `BACKUP_COPY_DIR` + `BACKUP_ENCRYPTION_KEY` tanımlıysa AES-256 ile şifreli bir kopyasını oraya da yazar (OneDrive klasörü → bulut). Açmak için: `npm run db:backup-decrypt -- <dosya.enc>`. Anahtarın bir kopyası şifre yöneticisinde durmalı.
