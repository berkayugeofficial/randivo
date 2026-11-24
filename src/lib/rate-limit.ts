import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";

/**
 * Veritabani tabanli sabit pencereli rate limit. Birden cok sunucu ornegi arasinda paylasilir.
 * true => izin verildi, false => limit asildi.
 * Yuksek trafikte Redis'e (or. Upstash) tasinabilir; arayuz ayni kalir.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const rows = await db.execute<{ ok: boolean }>(
    sql`select rate_limit_hit(${key}, ${limit}, ${windowSeconds}) as ok`,
  );
  return rows[0]?.ok === true;
}

export const LIMITS = {
  loginPerIp: [20, 15 * 60],
  loginPerEmail: [8, 15 * 60],
  registerPerIp: [5, 60 * 60],
  mutationPerUser: [120, 60],
  voicePerTenant: [120, 60],
  voiceAuthPerIp: [300, 60],
  voiceBookPerCaller: [5, 60 * 60],
  pushSubscribePerUser: [10, 60 * 60],
  importPerUser: [120, 60 * 60],
  // Salon kapak/logo yukleme (her yukleme sunucuda goruntu isler)
  imageUploadPerUser: [30, 60 * 60],
  publicImagePerIp: [600, 60],
  resetPerIp: [10, 60 * 60],
  resetPerEmail: [3, 60 * 60],
  resetConsumePerIp: [20, 60 * 60],
  publicSlotsPerIp: [120, 60],
  publicBookPerIp: [6, 60 * 60],
  publicBookPerPhone: [3, 24 * 60 * 60],
  publicManagePerIp: [60, 60 * 60],
  // Musteri ayni randevunun saatini gunde en fazla 3 kez degistirebilir (salona bildirim yagmurunu onler)
  publicReschedulePerBooking: [3, 24 * 60 * 60],
  // Hesabim: mevcut sifre tahminine karsi
  passwordChangePerUser: [8, 60 * 60],
  verifyResendPerUser: [3, 60 * 60],
  verifyEmailPerIp: [30, 60 * 60],
  emailChangePerUser: [5, 60 * 60],
  // Yazilim yonetici paneli
  adminLoginPerIp: [10, 15 * 60],
  adminLoginPerEmail: [5, 15 * 60],
  adminMutationPerAdmin: [120, 60],
  adminMfaPerAdmin: [6, 15 * 60],
} as const satisfies Record<string, readonly [number, number]>;

export async function limit(name: keyof typeof LIMITS, id: string) {
  const [n, w] = LIMITS[name];
  return rateLimit(`${name}:${id}`, n, w);
}
