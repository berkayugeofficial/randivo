import { limit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { IMAGE_KINDS, readImage, type ImageKind } from "@/lib/salon-images";

import { SLUG_RE } from "@/lib/public-booking";

/** Salon kapak/logo gorseli (herkese acik; sadece aktif salonlar). ?v= surumlu adresler uzun sure onbellekte kalir. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; kind: string }> }) {
  const { slug, kind } = await params;
  if (!SLUG_RE.test(slug) || !IMAGE_KINDS.includes(kind as ImageKind)) return new Response("Bulunamadı", { status: 404 });
  if (!(await limit("publicImagePerIp", await clientIp()))) return new Response("Çok fazla istek", { status: 429 });
  const img = await readImage(slug, kind as ImageKind);
  if (!img) return new Response("Bulunamadı", { status: 404 });
  const versioned = new URL(req.url).searchParams.has("v");
  return new Response(new Uint8Array(img.data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "Last-Modified": new Date(img.updated_at).toUTCString(),
      "X-Content-Type-Options": "nosniff",
      // Gorsel baska sitelerde de (WhatsApp onizlemesi vb.) gosterilebilsin
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
