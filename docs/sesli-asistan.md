# Sesli asistan (telefon AI) kurulumu

Müşteri sanal numarayı arar → sesli AI platformu konuşmayı yürütür → gerektiğinde bu uygulamanın
`/api/voice/tools` adresine **araç (tool) çağrısı** yapar → uygulama boş saatleri gerçek veritabanından
hesaplar ve randevuyu oluşturur → berberin telefonuna anlık bildirim gider.

AI hiçbir zaman saat uydurmaz; her bilgi sistemden gelir. Aynı saate iki randevu veritabanı kısıtıyla
engellenir (iki kişi aynı anda arasa bile sadece biri alır).

```
Müşteri ──(telefon)──> Sanal numara (Twilio vb.) ──> Sesli AI platformu (Vapi / Retell ...)
                                                         │  STT → LLM → TTS
                                                         ▼
                                    POST https://ALANADINIZ/api/voice/tools  (Bearer bvk_...)
                                                         │
                                         Postgres (RLS) ─┴─> Web Push → berberin telefonu
```

## 1. Uygulama tarafı

1. Panel → **Yönetim → Salon ve telefon**: sanal numarayı girin (ör. `+90 850 ...`).
2. **Yönetim → Sesli asistan → Anahtar oluştur**. Anahtar (`bvk_...`) yalnızca bir kez gösterilir.
   Veritabanında sadece SHA-256 özeti saklanır. Sızarsa "Anahtarı yenile" ile eskisini geçersiz kılın.
3. Uygulama internete **HTTPS** ile açık olmalı (ör. Vercel / kendi sunucunuz). Yerelde deneme için
   bir tünel (ör. Cloudflare Tunnel) kullanılabilir.

## 2. Platform tarafı (örnek: Vapi)

> Not: Platformların panel menüleri ve istek biçimleri zamanla değişebilir. Aşağıdaki adımları
> platformun güncel dokümantasyonuyla karşılaştırın. Türkçe konuşma tanıma/ses kalitesini ve
> gecikmeyi gerçek aramalarla mutlaka test edin.

1. Sanal numarayı platforma bağlayın (Twilio numarası içe aktarma veya platformdan numara alma).
2. Yeni bir asistan oluşturun: dil **Türkçe**, Türkçe destekleyen bir STT ve TTS sesi seçin.
3. **Server URL**: `https://ALANADINIZ/api/voice/tools`
   **Kimlik doğrulama**: `Authorization: Bearer bvk_...` başlığı (veya Vapi'nin secret alanı → `x-vapi-secret`).
4. Aşağıdaki 5 aracı (function tool) ekleyin, hepsi aynı Server URL'ye gider.
5. Sistem talimatını (system prompt) aşağıdan kopyalayın.

Uygulama iki istek biçimini destekler:

| Biçim | İstek | Yanıt |
|---|---|---|
| Vapi | `{ "message": { "type": "tool-calls", "toolCallList": [...], "call": { "customer": { "number": "+90..." } } } }` | `{ "results": [{ "toolCallId", "result" }] }` |
| Genel (Retell vb.) | `{ "name": "check_availability", "args": {...}, "caller": "+90..." }` | `{ "result": "..." }` |

### Araç tanımları (JSON Schema)

```json
[
  { "name": "get_salon_info",
    "description": "Salon adi, bugunun tarihi ve saati, hizmetler ve fiyatlar, berberler, calisma saatleri. Gorusmenin basinda bir kez cagir.",
    "parameters": { "type": "object", "properties": {} } },

  { "name": "check_availability",
    "description": "Belirli bir gun icin bos randevu saatlerini getirir. Gun doluysa en yakin musait gunu onerir.",
    "parameters": { "type": "object", "required": ["date", "service"], "properties": {
      "date":    { "type": "string", "description": "YYYY-MM-DD ya da 'bugun' / 'yarin'" },
      "service": { "type": "string", "description": "Hizmet adi, or. Sac kesimi" },
      "staff":   { "type": "string", "description": "Istenen berberin adi; fark etmezse bos birak" } } } },

  { "name": "book_appointment",
    "description": "Randevuyu olusturur. Sadece musteri saati ve bilgileri ONAYLADIKTAN sonra cagir.",
    "parameters": { "type": "object", "required": ["date", "time", "service"], "properties": {
      "date":           { "type": "string", "description": "YYYY-MM-DD" },
      "time":           { "type": "string", "description": "SS:DD, or. 14:30" },
      "service":        { "type": "string" },
      "customer_name":  { "type": "string", "description": "Arayan kayitli musteriyse bos birakilabilir; baskasi adina randevuysa o kisinin adi" },
      "customer_phone": { "type": "string", "description": "Sadece arayan numara gizliyse ya da musteri baska numara verirse" },
      "staff":          { "type": "string" } } } },

  { "name": "find_appointments",
    "description": "Arayan numaraya ait gelecek randevulari listeler (iptal/degisiklik icin).",
    "parameters": { "type": "object", "properties": {} } },

  { "name": "cancel_appointment",
    "description": "Arayan numaraya ait bir randevuyu iptal eder. Once find_appointments ile id'yi al ve musteriden onay iste.",
    "parameters": { "type": "object", "required": ["appointment_id"], "properties": {
      "appointment_id": { "type": "string", "description": "find_appointments sonucundaki id" } } } }
]
```

### Sistem talimatı (Türkçe)

```
Sen {SALON ADI} berber salonunun telefon asistanısın. Kibar, kısa ve doğal konuş; cümlelerin kısa olsun.
Görüşmenin başında kendini bir yapay zeka asistanı olarak tanıt ve get_salon_info aracını çağır.

Kurallar:
- Bugünün tarihini ve saatini sadece get_salon_info sonucundan al. "Yarın", "cuma" gibi ifadeleri YYYY-MM-DD'ye çevir.
- Asla saat uydurma. Boş saatleri yalnızca check_availability ile öğren.
- Telefonla en fazla 1 hafta sonrasına randevu verilir (son gün get_salon_info'da yazar). Daha ileri bir tarih istenirse bunu söyle ve en geç o güne kadar bir gün öner.
- Müşteriye en fazla 3-4 saat seçeneği söyle; hepsini okuma.
- Randevuyu oluşturmadan önce gün, saat, hizmet ve ismi tekrar edip onay al. Sonra book_appointment çağır.
- book_appointment "uygun değil" derse özür dile, check_availability ile yeni saatler sun.
- Telefon numarası sadece arayan numara gizliyse sorulur.
- get_salon_info arayanın KAYITLI müşteri olduğunu söylerse onu adıyla karşıla ("Hoş geldiniz Mehmet Bey") ve adını tekrar sorma.
  Başka biri adına randevu alıyorsa o kişinin adını customer_name olarak gönder.
- Ödeme salonda nakit yapılır; ödeme bilgisi isteme.
- Fiyat ve hizmet bilgisini sadece get_salon_info sonucundan ver.
- İptal için find_appointments ile randevuyu bul, müşteriden onay al, cancel_appointment çağır.
- Sistem hatası olursa özür dile ve salonu daha sonra aramasını öner. Konu dışı isteklere nazikçe dön.
- Görüşmeyi randevu bilgisini tekrar ederek ve teşekkür ederek bitir.
```

## 3. Güvenlik notları

- Anahtar olmadan veya yanlış anahtarla gelen istekler `401` döner; IP başına ve salon başına rate limit vardır.
- Aynı numaradan saatte en fazla 5 randevu alınabilir (spam koruması).
- Randevu listeleme ve iptal **sadece arayan numaraya ait** randevular için yapılır; gizli numarayla iptal yapılamaz.
- AI'nın ürettiği tüm parametreler sunucuda doğrulanır (zod şemaları); geçersiz girdiler reddedilir.
- KVKK: Platformun ses kaydı ve transkript saklama ayarlarını gözden geçirin; gerekmiyorsa kapatın veya kısa süre tutun.
  Arayana kaydın amacı hakkında aydınlatma yapın.

## 4. Elle test

```bash
curl -X POST https://ALANADINIZ/api/voice/tools \
  -H "Authorization: Bearer bvk_..." -H "Content-Type: application/json" \
  -d '{"name":"check_availability","caller":"+905321112233","args":{"date":"yarin","service":"sac kesimi"}}'
```

---

# Hatırlatma aramaları (yapay zeka müşteriyi arar)

Randevudan belirli bir süre önce (Yönetim → Randevu hatırlatma: 2–48 saat) yapay zeka müşteriyi arar,
randevuyu hatırlatır; müşteri **onaylayabilir**, **iptal edebilir**, **başka saate alabilir** ya da
**"beni aramayın"** diyebilir. Sonuç takvimde rozet olarak görünür: Aranıyor · Hatırlatıldı · Onayladı ·
Telefonda iptal etti · Ulaşılamadı · Aranmak istemiyor. Takvimdeki **"AI ile hatırlat"** düğmesiyle tek bir
randevu için hemen arama da başlatılabilir.

## Kurallar
- Sadece salonun belirlediği saatlerde aranır (varsayılan 10:00–20:00).
- Randevu hatırlatma süresi içinde alındıysa aranmaz (müşteri zaten yeni randevu aldı).
- Ulaşılamazsa 45 dakika sonra bir kez daha denenir; en fazla 2 deneme.
- "Beni aramayın" diyen müşteri (veya müşteri sayfasında "Aranmasın" işaretlenen) bir daha aranmaz.
- Maliyet/kötüye kullanım sınırı: salon başına saatte 60, numara başına günde 3 arama.

## 1. Platformda hatırlatma asistanı (örnek: Vapi)
Gelen aramaları karşılayan asistandan **ayrı** bir asistan oluşturun:
- Aynı Server URL ve anahtar: `https://ALANADINIZ/api/voice/tools` + `Authorization: Bearer bvk_...`
- Araçlar: `confirm_appointment`, `cancel_appointment`, `check_availability`, `book_appointment`, `opt_out_reminders`
- Arama sonu raporu (`end-of-call-report`) aynı adrese gönderilmeli; "ulaşılamadı" durumu buradan gelir.
- İlk mesaj ve talimatta şu değişkenler kullanılabilir (uygulama her aramada doldurur):
  `{{customerName}} {{customerFirstName}} {{salonName}} {{appointmentId}} {{appointmentDate}} {{appointmentTime}} {{serviceName}} {{staffName}}`

Ek araç tanımları:
```json
[
  { "name": "confirm_appointment",
    "description": "Musteri randevuya gelecegini onayladiginda cagir.",
    "parameters": { "type": "object", "required": ["appointment_id"], "properties": {
      "appointment_id": { "type": "string", "description": "{{appointmentId}}" } } } },
  { "name": "opt_out_reminders",
    "description": "Musteri bir daha hatirlatma icin aranmak istemedigini soylerse cagir.",
    "parameters": { "type": "object", "properties": {} } }
]
```

İlk mesaj:
```
Merhaba {{customerFirstName}} Bey/Hanım, ben {{salonName}}'un yapay zeka asistanıyım. {{appointmentDate}} saat {{appointmentTime}} {{serviceName}} randevunuzu hatırlatmak için arıyorum. Gelebilecek misiniz?
```

Talimat:
```
Sen {{salonName}} adına randevu hatırlatma araması yapan bir yapay zeka asistanısın. Kısa, kibar ve doğal konuş.
Randevu: {{appointmentDate}} saat {{appointmentTime}}, {{serviceName}}, berber {{staffName}}. Randevu kimliği: {{appointmentId}}.
- Müşteri gelecekse confirm_appointment(appointment_id={{appointmentId}}) çağır, teşekkür et ve kapat.
- Gelemeyecekse başka bir saat isteyip istemediğini sor. İsterse check_availability ile boş saatleri bul,
  seçtiği saat için book_appointment çağır, ardından eski randevu için cancel_appointment çağır.
  İstemezse sadece cancel_appointment çağır.
- "Beni aramayın", "bir daha aramayın" derse opt_out_reminders çağır, özür dile ve kapat.
- Telesekretere düştüysen kısa bir hatırlatma mesajı bırak ve kapat.
- Kimlik, ödeme veya kişisel bilgi isteme. Konu dışı konuşmaya girme. Görüşmeyi 1-2 dakikada bitir.
```

## 2. Uygulamada
Yönetim → **Randevu hatırlatma**: platformun özel API anahtarı (şifreli saklanır), hatırlatma asistanı kimliği,
numara kimliği (phone number ID), ne zaman aranacağı ve arama saatleri.

## 3. Zamanlayıcı
Uygulama 5 dakikada bir `POST /api/cron/reminders` çağrılmalıdır (`Authorization: Bearer <CRON_SECRET>`):
- Vercel: `vercel.json` → `{"crons":[{"path":"/api/cron/reminders","schedule":"*/5 * * * *"}]}` ve `CRON_SECRET` ortam değişkeni
- Kendi sunucunuz: `*/5 * * * * curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://ALANADINIZ/api/cron/reminders`
- Yerelde: `npm run reminders`
- Gerçek arama yapmadan denemek için `.env.local` içine `VOICE_OUTBOUND_DRY_RUN=1` ekleyin (aramalar sadece loglanır).

## 4. Yasal notlar (hukuki danışmanlık değildir)
- Randevu hatırlatma bilgilendirme amaçlıdır; tanıtım/kampanya araması **yapılmamalıdır** (bu, İYS onayı gerektirir).
- Aramanın başında yapay zeka olduğunu söyleyin; "beni aramayın" talebine her zaman uyulur (sistem bunu kaydeder).
- KVKK aydınlatma metninde müşterilere hatırlatma araması yapılabileceğini belirtin.
- Platformun ses kaydı/transkript ayarlarını gözden geçirin; gerekmiyorsa kapatın.

# WhatsApp
Takvimde, müşteri listesinde ve müşteri sayfasında WhatsApp düğmesi vardır. Tıklayınca WhatsApp hazır bir mesajla
açılır (randevu kartında hatırlatma mesajı); mesaj gönderilmeden önce düzenlenebilir. Ek bir hesap veya API gerekmez.
Otomatik (insansız) WhatsApp mesajı için WhatsApp Business Platform (Cloud API) onayı ve onaylı mesaj şablonları gerekir.
