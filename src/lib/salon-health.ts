/**
 * Yonetici paneli: bir salon "calisiyor mu". Saf fonksiyon (test edilebilir).
 * Sadece isi bozan durumlar sayilir (giris yapmamak, dogrulanmamis e-posta gibi seyler sorun degildir).
 *  bad:  musteriler randevu alamiyor ya da hatirlatmalar gitmiyor
 *  warn: kismen bozuk (bazi SMS'ler gitmedi, acik hata var)
 */
export type SalonStats = {
  staffActive: number;
  servicesActive: number;
  hoursRows: number;
  smsEnabled: boolean;
  smsSent7d: number;
  smsFailed7d: number;
  openCritical: number;
  openError: number;
};

export type HealthLevel = "ok" | "warn" | "bad";
export type SalonHealth = { level: HealthLevel; issues: { level: Exclude<HealthLevel, "ok">; text: string }[] };

export function salonHealth(s: SalonStats, ctx: { smsReady: boolean }): SalonHealth {
  const issues: SalonHealth["issues"] = [];
  const bad = (text: string) => issues.push({ level: "bad", text });
  const warn = (text: string) => issues.push({ level: "warn", text });

  if (s.staffActive === 0) bad("Aktif berber yok, randevu alınamıyor");
  else if (s.hoursRows === 0) bad("Çalışma saati yok, boş saat çıkmıyor");
  if (s.servicesActive === 0) bad("Hizmet yok, randevu alınamıyor");

  if (s.smsEnabled) {
    if (!ctx.smsReady) bad("SMS hatırlatma açık ama sunucuda SMS ayarı yok");
    else if (s.smsFailed7d > 0) {
      const most = s.smsFailed7d >= 3 && s.smsFailed7d > s.smsSent7d;
      (most ? bad : warn)(`Son 7 günde ${s.smsFailed7d} SMS gitmedi`);
    }
  }

  if (s.openCritical > 0) bad(`${s.openCritical} kritik hata`);
  else if (s.openError > 0) warn(`${s.openError} açık hata`);

  const level: HealthLevel = issues.some((i) => i.level === "bad") ? "bad" : issues.length ? "warn" : "ok";
  return { level, issues };
}
