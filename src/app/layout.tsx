import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Yazi tipi derleme sirasinda indirilip uygulamayla birlikte sunulur (harici istek yok, CSP uyumlu)
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Berber Randevu", template: "%s · Berber Randevu" },
  description: "Berber salonları için randevu yönetimi ve sesli asistan",
  applicationName: "Berber Randevu",
  appleWebApp: { capable: true, title: "Berber", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={inter.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
