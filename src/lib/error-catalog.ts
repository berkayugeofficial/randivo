/**
 * Yonetici panelinde gosterilen hata turleri: ne oldugu, ne kadar ciddi oldugu ve nasil cozulecegi.
 * Saf modul (sunucu/istemci bagimsiz). Yeni bir hata turu eklerken buraya bir satir ekleyin.
 */
/** Sadece isi bozan durumlar kaydedilir: critical = tum sistemi etkiler, error = bir salonu ya da islemi etkiler */
export type LogLevel = "critical" | "error";

export type CatalogEntry = {
  title: string;
  level: LogLevel;
  /** Kisa aciklama: neyi etkiliyor */
  impact: string;
  /** Adim adim cozum */
  fix: string[];
};

export const ERROR_CATALOG = {
  // ---------------- SMS (Netgsm) ----------------
  "sms.config": {
    title: "SMS sağlayıcısı ayarlanmamış",
    level: "critical",
    impact: "Hiçbir salona hatırlatma SMS'i gitmiyor.",
    fix: [
      "Sunucu ortam değişkenlerine NETGSM_USERNAME, NETGSM_PASSWORD ve NETGSM_HEADER ekleyin.",
      "NETGSM_HEADER, Netgsm panelinde onaylanmış gönderici adınız olmalı.",
      "Uygulamayı yeniden başlatın ve bir sonraki 5 dakikalık turda SMS'lerin gittiğini kontrol edin.",
    ],
  },
  "sms.auth": {
    title: "Netgsm giriş bilgisi reddedildi (kod 30)",
    level: "critical",
    impact: "Hiçbir SMS gönderilemiyor.",
    fix: [
      "Netgsm kullanıcı adı ve şifresini kontrol edin (API alt kullanıcısı kullanıyorsanız onun bilgileri).",
      "Netgsm panelinde API erişimi açık mı bakın.",
      "Netgsm'de IP kısıtlaması varsa sunucunuzun IP adresini izinli listeye ekleyin.",
    ],
  },
  "sms.header": {
    title: "SMS başlığı tanımsız (kod 40)",
    level: "critical",
    impact: "Hiçbir SMS gönderilemiyor.",
    fix: [
      "NETGSM_HEADER değeri Netgsm panelindeki onaylı başlıkla birebir aynı olmalı (büyük/küçük harf dahil).",
      "Başlık onayı henüz çıkmadıysa Netgsm'den durumunu sorun.",
    ],
  },
  "sms.iys": {
    title: "İYS engeli (kod 50/51)",
    level: "error",
    impact: "Bazı müşterilere SMS gitmiyor.",
    fix: [
      "Hatırlatma SMS'leri bilgilendirme mesajıdır; NETGSM_IYSFILTER değerini boş bırakın.",
      "Sorun sürerse Netgsm'e mesajların 'bilgilendirme' olarak gönderildiğini teyit ettirin.",
    ],
  },
  "sms.text": {
    title: "SMS metni reddedildi (kod 20)",
    level: "error",
    impact: "Bu salonun hatırlatmaları gitmiyor.",
    fix: [
      "Salon adında özel karakter ya da çok uzun ad olabilir; salon adını kısaltmayı deneyin.",
      "Sorun sürerse hata ayrıntısını Netgsm desteğine iletin.",
    ],
  },
  "sms.params": {
    title: "Netgsm isteği hatalı (kod 70)",
    level: "error",
    impact: "SMS gönderilemiyor.",
    fix: ["Uygulama güncel mi kontrol edin; Netgsm API'si değişmiş olabilir.", "Hata ayrıntısını yazılım desteğine iletin."],
  },

  "sms.provider": {
    title: "Netgsm SMS'leri kabul etmiyor",
    level: "error",
    impact: "Tekrar denemelere rağmen hatırlatma SMS'leri gitmedi.",
    fix: [
      "Genelde kendiliğinden düzelir; sayaç artmaya devam ediyorsa Netgsm durum sayfasına bakın.",
      "Netgsm hesabınızda kredi kaldığından emin olun.",
    ],
  },
  "sms.network": {
    title: "Netgsm'e bağlanılamadı",
    level: "error",
    impact: "Tekrar denemelere rağmen hatırlatma SMS'leri gitmedi.",
    fix: ["Sunucunun internet bağlantısını kontrol edin.", "Sorun 1 saatten uzun sürerse Netgsm'in erişilebilir olduğunu doğrulayın."],
  },
  "sms.unknown": {
    title: "SMS gönderilemedi (bilinmeyen hata)",
    level: "error",
    impact: "Bu salonun bazı hatırlatmaları gitmedi.",
    fix: ["Hata ayrıntısındaki Netgsm kodunu Netgsm dokümanında arayın.", "Gerekirse Netgsm desteğine ayrıntıyı iletin."],
  },

  // ---------------- E-posta ----------------
  "mail.config": {
    title: "E-posta gönderimi ayarlanmamış",
    level: "critical",
    impact: "Şifre sıfırlama ve e-posta doğrulama e-postaları gitmiyor.",
    fix: [
      "Resend hesabı açın ve alan adınızı doğrulayın.",
      "Sunucu ortam değişkenlerine RESEND_API_KEY ve MAIL_FROM (ör. Berber Randevu <no-reply@alanadiniz.com>) ekleyin.",
      "Uygulamayı yeniden başlatın.",
    ],
  },
  "mail.rejected": {
    title: "E-posta sağlayıcısı isteği reddetti",
    level: "error",
    impact: "E-postalar gitmiyor.",
    fix: [
      "401/403: RESEND_API_KEY geçersiz ya da silinmiş; yeni anahtar oluşturun.",
      "422: MAIL_FROM'daki alan adı Resend'de doğrulanmamış; DNS kayıtlarını tamamlayın.",
      "429: gönderim sınırı aşıldı; Resend planınızı kontrol edin.",
    ],
  },
  "mail.network": {
    title: "E-posta sağlayıcısına bağlanılamadı",
    level: "error",
    impact: "Şifre sıfırlama ya da doğrulama e-postası gitmedi.",
    fix: ["Sunucunun internet bağlantısını kontrol edin.", "Resend durum sayfasına bakın."],
  },

  // ---------------- Bildirim / canli guncelleme ----------------

  "realtime.listen": {
    title: "Canlı takvim güncellemesi başlatılamadı",
    level: "error",
    impact: "Panelde yeni randevular sayfa yenilenmeden görünmüyor.",
    fix: ["Veritabanı bağlantısını kontrol edin.", "Uygulamayı yeniden başlatın."],
  },

  // ---------------- Zamanlayici ----------------
  "cron.failed": {
    title: "Hatırlatma turu çöktü",
    level: "critical",
    impact: "Bu turda hiçbir hatırlatma gönderilmedi.",
    fix: [
      "Hata mesajına bakın; genelde veritabanı bağlantısı ya da eksik ayardır.",
      "Sorunu giderdikten sonra bir sonraki tur (5 dk) başarılı olunca bu kaydı 'Çözüldü' yapın.",
    ],
  },



  // ---------------- Telefon asistani ----------------
  "voice.tool": {
    title: "Telefon asistanı işlemi başarısız",
    level: "error",
    impact: "Arayan müşteriye randevu verilememiş olabilir.",
    fix: [
      "Salonun hizmet, berber ve çalışma saatleri tanımlı mı kontrol edin.",
      "Hata mesajı veritabanı ile ilgiliyse sunucu durumunu kontrol edin.",
    ],
  },

  // ---------------- Bot korumasi ----------------
  "turnstile.config": {
    title: "Bot koruması anahtarı hatalı",
    level: "critical",
    impact: "Formlar bot kontrolü olmadan kabul ediliyor (sahte randevu riski).",
    fix: [
      "Cloudflare panelinde Turnstile > site ayarlarından gizli anahtarı (secret key) kopyalayın.",
      "Sunucuda TURNSTILE_SECRET_KEY değerini güncelleyip uygulamayı yeniden başlatın.",
    ],
  },
  "turnstile.unreachable": {
    title: "Bot korumasına ulaşılamadı",
    level: "error",
    impact: "Cloudflare'a ulaşılamadığı için bazı formlar bot kontrolü olmadan kabul edildi.",
    fix: ["Genelde kısa süreli bir ağ sorunudur; tekrarlıyorsa sunucunun internet erişimini kontrol edin."],
  },

  // ---------------- Online randevu ----------------
  "booking.online": {
    title: "Online randevu işlemi başarısız",
    level: "error",
    impact: "Müşteri online randevu alamamış ya da değiştirememiş olabilir.",
    fix: [
      "Salonun online randevu sayfasını açıp bir randevu denemesi yapın.",
      "Hata mesajı tekrarlıyorsa ayrıntıyı yazılım desteğine iletin.",
    ],
  },

  // ---------------- Hesap / giris ----------------
  "auth.register": {
    title: "Salon kaydı oluşturulamadı",
    level: "error",
    impact: "Davetli bir berber salonunu açamadı.",
    fix: ["Hata mesajına bakın; veritabanı sorunu olabilir.", "Berbere yeni bir davet linki gönderin."],
  },


  // ---------------- Genel ----------------
  "action.unexpected": {
    title: "Panelde beklenmeyen hata",
    level: "error",
    impact: "Salon bir işlemi tamamlayamadı ve 'Beklenmeyen bir hata oluştu' gördü.",
    fix: [
      "Hata mesajına bakın; aynı işlem tekrar tekrar hata veriyorsa yazılım hatasıdır.",
      "Ayrıntıyı (mesaj ve zaman) yazılım desteğine iletin.",
    ],
  },
  "server.unhandled": {
    title: "Sunucuda yakalanmamış hata",
    level: "error",
    impact: "Bir sayfa açılırken hata sayfası gösterildi.",
    fix: [
      "Ayrıntıdaki sayfa yolunu açıp hatanın tekrarlanıp tekrarlanmadığına bakın.",
      "Veritabanı ya da eksik ayar kaynaklı olabilir; düzelmiyorsa yazılım desteğine iletin.",
    ],
  },
} as const satisfies Record<string, CatalogEntry>;

export type ErrorCode = keyof typeof ERROR_CATALOG;

const UNKNOWN: CatalogEntry = {
  title: "Bilinmeyen hata",
  level: "error",
  impact: "Etkisi bilinmiyor.",
  fix: ["Hata mesajını ve zamanını yazılım desteğine iletin."],
};

export const catalogEntry = (code: string): CatalogEntry => (ERROR_CATALOG as Record<string, CatalogEntry>)[code] ?? UNKNOWN;

/**
 * Netgsm hata mesajindan ("Netgsm kod 40: ...") katalog kodu.
 * null: sistem sorunu degil (tek musterinin numarasi hatali) -> kaydedilmez.
 */
export function smsErrorCode(message: string): ErrorCode | null {
  if (/ayarlanmamis/i.test(message)) return "sms.config";
  if (/sadece Turkiye cep/i.test(message)) return null;
  const m = /Netgsm kod (\d+)/.exec(message);
  if (m) {
    const c = m[1]!;
    if (c === "30") return "sms.auth";
    if (c === "40") return "sms.header";
    if (c === "50" || c === "51") return "sms.iys";
    if (c === "20") return "sms.text";
    if (c === "70") return "sms.params";
    if (["80", "85", "100", "101"].includes(c)) return "sms.provider";
    return "sms.unknown";
  }
  if (/Netgsm HTTP (5\d\d|429)/.test(message)) return "sms.provider";
  if (/Netgsm HTTP/.test(message)) return "sms.unknown";
  return "sms.network";
}

/** E-posta saglayici HTTP durumundan kod */
export const mailErrorCode = (status: number | null): ErrorCode => (status === null ? "mail.network" : "mail.rejected");

/**
 * Log mesajindan kisisel veri ve gizli bilgiyi temizler: e-posta, telefon, uzun anahtar/jeton benzeri dizeler.
 * Hata kayitlari yonetici panelinde gosterilir; musteri verisi oraya tasinmamali.
 */
export function scrubMessage(input: unknown, max = 500): string {
  let s = typeof input === "string" ? input : input instanceof Error ? input.message : String(input ?? "");
  s = s
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[e-posta]")
    .replace(/\+?\d[\d\s()-]{8,}\d/g, "[telefon]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[gizli]")
    .replace(/(password|sifre|token|secret|key)=\S+/gi, "$1=[gizli]");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** URL yolundaki jeton benzeri parcalari maskeler (/randevum/abc...xyz -> /randevum/:jeton) */
export const scrubPath = (path: string) =>
  path.split("?")[0]!.split("/").map((p) => (p.length >= 20 ? ":jeton" : p)).join("/").slice(0, 200);
