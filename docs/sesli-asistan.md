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
