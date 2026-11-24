import { audit } from "@/lib/audit";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/auth";
import { json, sameOrigin } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { deleteImage, IMAGE_KINDS, ImageError, MAX_UPLOAD_BYTES, processImage, saveImage, type ImageKind } from "@/lib/salon-images";

/**
 * Salon kapak fotografi / logo yukleme (sadece salon sahibi, aktif salon).
 * Server action yerine route: fotograflar action govde sinirindan (100 KB) buyuk.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Yetkisiz istek" }, 403);
  const user = await getSession();
  if (!user || user.role !== "owner" || user.tenantStatus !== "active") return json({ error: "Yetkisiz" }, 403);
  if (!(await limit("imageUploadPerUser", user.userId))) return json({ error: "Çok fazla yükleme yaptınız, biraz sonra deneyin." }, 429);

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64_000) return json({ error: "Fotoğraf çok büyük (en fazla 8 MB)." }, 413);

  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: "Dosya alınamadı" }, 400); }
  const kind = String(form.get("kind") ?? "") as ImageKind;
  const file = form.get("file");
  if (!IMAGE_KINDS.includes(kind) || !(file instanceof File)) return json({ error: "Geçersiz istek" }, 400);
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) return json({ error: "Fotoğraf çok büyük (en fazla 8 MB)." }, 413);

  try {
    const img = await processImage(Buffer.from(await file.arrayBuffer()), kind);
    await saveImage(user.tenantId, kind, img);
  } catch (err) {
    if (err instanceof ImageError) return json({ error: err.message }, 400);
    throw err;
  }
  await withTenant(user.tenantId, (tx) =>
    audit(tx, { tenantId: user.tenantId, userId: user.userId, action: `image.${kind}`, entity: "tenant", entityId: user.tenantId }),
  );
  return json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Yetkisiz istek" }, 403);
  const user = await getSession();
  if (!user || user.role !== "owner" || user.tenantStatus !== "active") return json({ error: "Yetkisiz" }, 403);
  const kind = new URL(req.url).searchParams.get("kind") as ImageKind;
  if (!IMAGE_KINDS.includes(kind)) return json({ error: "Geçersiz istek" }, 400);
  await deleteImage(user.tenantId, kind);
  await withTenant(user.tenantId, (tx) =>
    audit(tx, { tenantId: user.tenantId, userId: user.userId, action: `image.${kind}.delete`, entity: "tenant", entityId: user.tenantId }),
  );
  return json({ ok: true });
}
