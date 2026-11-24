import "server-only";
import sharp from "sharp";
import { sql } from "drizzle-orm";
import { db, withTenant } from "@/db/client";

/**
 * Salon kapak fotografi ve logosu. Yuklenen dosya sunucuda yeniden kodlanir:
 * - sadece gercek JPEG/PNG/WebP kabul edilir (uzantiya degil icerige bakilir),
 * - telefonun dondurme bilgisine gore duzeltilir, kucultulur, WebP'ye cevrilir,
 * - EXIF/GPS dahil tum ustveri silinir (sharp varsayilan olarak yazmaz).
 */
export type ImageKind = "logo" | "cover";
export const IMAGE_KINDS: ImageKind[] = ["logo", "cover"];
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const SPEC: Record<ImageKind, { max: number; quality: number }> = {
  cover: { max: 1600, quality: 78 }, // genis fotograf; sayfada kirpilarak gosterilir
  logo: { max: 320, quality: 88 }, // kare alana sigdirilir, seffaflik korunur
};

export class ImageError extends Error {}

export async function processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number }> {
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw new ImageError("Dosya okunamadı. JPG, PNG veya WebP fotoğraf seçin.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new ImageError("Sadece JPG, PNG veya WebP fotoğraf yükleyebilirsiniz.");
  }
  if ((meta.width ?? 0) < 64 || (meta.height ?? 0) < 64) throw new ImageError("Fotoğraf çok küçük.");

  const s = SPEC[kind];
  try {
    let source: Buffer = input;
    if (kind === "logo") {
      // Logonun etrafindaki duz renkli bos kenari kirp: kucuk boyutta (panel, sayfa basligi) okunabilsin.
      // Tamamen duz bir gorselde kirpma hata verir; o zaman oldugu gibi kullanilir.
      source = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().trim({ threshold: 24 })
        .extend({ top: 8, bottom: 8, left: 8, right: 8, extendWith: "copy" })
        .png().toBuffer()
        .catch(() => input);
    }
    const { data, info } = await sharp(source, { limitInputPixels: 40_000_000, animated: false })
      .rotate() // EXIF yonune gore dik cevir (ustveri sonra silinir)
      .resize(
        kind === "logo"
          ? { width: s.max, height: s.max, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: true }
          : { width: s.max, height: s.max, fit: "inside", withoutEnlargement: true },
      )
      .webp({ quality: s.quality, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageError("Fotoğraf işlenemedi. Başka bir fotoğraf deneyin.");
  }
}

export async function saveImage(tenantId: string, kind: ImageKind, img: { data: Buffer; width: number; height: number }) {
  await withTenant(tenantId, (tx) =>
    tx.execute(sql`
      insert into tenant_images (tenant_id, kind, data, width, height)
      values (${tenantId}, ${kind}, ${img.data}, ${img.width}, ${img.height})
      on conflict (tenant_id, kind) do update
        set data = excluded.data, width = excluded.width, height = excluded.height, updated_at = now()`),
  );
}

export async function deleteImage(tenantId: string, kind: ImageKind) {
  await withTenant(tenantId, (tx) => tx.execute(sql`delete from tenant_images where kind = ${kind}`));
}

export type SalonImages = Partial<Record<ImageKind, { url: string; width: number; height: number }>>;

/** Salonun gorsel adresleri (surum parametresiyle; degisince tarayici yenisini alir) */
export async function salonImages(slug: string): Promise<SalonImages> {
  const rows = await db.execute<{ kind: ImageKind; updated_at: string | Date; width: number; height: number }>(
    sql`select * from public_tenant_images(${slug})`,
  );
  const out: SalonImages = {};
  for (const r of rows) {
    out[r.kind] = { url: imageUrl(slug, r.kind, new Date(r.updated_at)), width: r.width, height: r.height };
  }
  return out;
}

export const imageUrl = (slug: string, kind: ImageKind, v: Date) =>
  `/api/salon-gorsel/${encodeURIComponent(slug)}/${kind}?v=${v.getTime().toString(36)}`;

export async function readImage(slug: string, kind: ImageKind) {
  const rows = await db.execute<{ data: Buffer; updated_at: string | Date }>(sql`select * from public_tenant_image(${slug}, ${kind})`);
  return rows[0] ?? null;
}
