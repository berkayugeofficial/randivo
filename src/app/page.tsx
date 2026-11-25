import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Landing } from "@/components/landing/landing";

export const metadata: Metadata = {
  title: { absolute: "Randivo · Berber salonları için online randevu sistemi" },
  description:
    "Müşterileriniz 7/24 online randevu alır, SMS ve WhatsApp hatırlatması kendiliğinden gider, randevular telefonunuza anında düşer. Berber salonları için Türkçe randevu sistemi.",
  alternates: { canonical: "/" },
  // Tanitim sayfasi arama motorlarinda bulunabilsin (uygulamanin geri kalani kapali)
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "Randivo",
    title: "Randivo · Koltuğunuz boş kalmasın.",
    description: "Berber salonları için online randevu, SMS/WhatsApp hatırlatma ve telefon asistanı.",
  },
};

/** Giris yapmis kullanici panele; ziyaretci tanitim sayfasina. */
export default async function Home() {
  if (await getSession()) redirect("/panel");
  return <Landing />;
}
