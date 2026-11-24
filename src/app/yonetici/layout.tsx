import type { Metadata } from "next";

// Yonetici paneli arama motorlarina girmez, baska sitelere adres sizdirmaz
export const metadata: Metadata = {
  title: { default: "Yazılım Yönetimi", template: "%s · Yazılım Yönetimi" },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return children;
}
