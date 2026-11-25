import type { MetadataRoute } from "next";

/** Arama motorlari: tanitim sayfasi, yasal metinler ve salonlarin randevu sayfalari acik; panel ve API kapali. */
export default function robots(): MetadataRoute.Robots {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  return {
    rules: [{ userAgent: "*", allow: ["/", "/s/", "/yasal/"], disallow: ["/panel", "/yonetici", "/api/", "/r/", "/randevum/", "/kayit/", "/sifre-yenile/", "/eposta-dogrula"] }],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
