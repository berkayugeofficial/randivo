import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  const now = new Date();
  return [
    { url: `${origin}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${origin}/yasal/aydinlatma`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${origin}/yasal/gizlilik`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${origin}/yasal/kosullar`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}
