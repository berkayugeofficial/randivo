// SMS ve WhatsApp'taki kisa randevu baglantisi: /r/<token> -> /randevum/<token>
// Kisa tutuldu ki SMS tek parca (tek ucret) kalsin.
import { SIGNED_TOKEN_RE } from "@/lib/booking-link-core";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = new URL(SIGNED_TOKEN_RE.test(token) ? `/randevum/${token}` : "/", req.url);
  return new Response(null, { status: 302, headers: { Location: target.pathname, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
}
