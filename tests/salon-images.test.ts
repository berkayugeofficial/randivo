/**
 * Salon gorselleri: fotograf isleme (ustveri silme, bicim kontrolu) ve salonlar arasi izolasyon.
 */
import { config } from "dotenv";
import postgres from "postgres";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
config({ path: ".env.local", quiet: true });

const { processImage, ImageError } = await import("../src/lib/salon-images");

const app = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const admin = postgres(process.env.DATABASE_URL_ADMIN!, { max: 1, onnotice: () => {} });
const sfx = Math.random().toString(36).slice(2, 8);
let A: string;
let B: string;
const slugA = `gorsel-a-${sfx}`;

const asTenant = <R>(t: string, fn: (tx: postgres.TransactionSql) => Promise<R>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${t}, true)`;
    return fn(tx);
  }) as Promise<R>;

// Konum (GPS) ve kamera bilgisi iceren, yan yatik cekilmis ornek telefon fotografi
const phonePhoto = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: { r: 120, g: 80, b: 40 } } })
    .jpeg()
    .withExif({ IFD0: { Make: "TestPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 0/1 0/1" } })
    .withMetadata({ orientation: 6 })
    .toBuffer();

beforeAll(async () => {
  const reg = async (n: string, slug: string) =>
    (await app`select * from register_tenant(${"Gorsel " + n}, ${slug}, ${`gorsel-${n}-${sfx}@test.local`}, ${"Usta"}, ${"x"})`)[0]!.tenant_id as string;
  A = await reg("a", slugA);
  B = await reg("b", `gorsel-b-${sfx}`);
  // Yeni kayit onay bekler; gorseller sadece aktif salonda herkese acik
  await admin`update tenants set status = 'active' where id in (${A}, ${B})`;
});

afterAll(async () => {
  await app.end();
  await admin.end();
});

describe("processImage", () => {
  it("WebP'ye cevirir, kucultur, yonu duzeltir ve EXIF/GPS'i siler", async () => {
    const out = await processImage(await phonePhoto(), "cover");
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    // Orientation 6 => 90 derece donduruldu: dikey oldu, uzun kenar 1600'e indi
    expect([out.width, out.height]).toEqual([800, 1600]);
  });

  it("logoyu kare alana sigdirir", async () => {
    const out = await processImage(await phonePhoto(), "logo");
    expect([out.width, out.height]).toEqual([320, 320]);
  });

  it("resim olmayan dosyayi reddeder", async () => {
    await expect(processImage(Buffer.from("<svg onload=alert(1)>"), "cover")).rejects.toBeInstanceOf(ImageError);
    await expect(processImage(Buffer.from("%PDF-1.4 sahte"), "logo")).rejects.toBeInstanceOf(ImageError);
  });

  it("desteklenmeyen bicimi (GIF) reddeder", async () => {
    const gif = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#fff" } }).gif().toBuffer();
    await expect(processImage(gif, "cover")).rejects.toThrow("JPG, PNG veya WebP");
  });
});

describe("tenant_images", () => {
  it("salon kendi gorselini kaydeder; herkese acik fonksiyon sadece veriyi doner", async () => {
    const img = await processImage(await phonePhoto(), "logo");
    await asTenant(A, (tx) => tx`insert into tenant_images (tenant_id, kind, data, width, height) values (${A}, 'logo', ${img.data}, ${img.width}, ${img.height})`);
    const [meta] = await app`select * from public_tenant_images(${slugA})`;
    expect(meta).toMatchObject({ kind: "logo", width: 320, height: 320 });
    const [row] = await app`select * from public_tenant_image(${slugA}, 'logo')`;
    expect(Buffer.compare(row!.data, img.data)).toBe(0);
  });

  it("baska salon gorseli goremez, degistiremez, silemez", async () => {
    expect((await asTenant(B, (tx) => tx`select * from tenant_images`)).length).toBe(0);
    await asTenant(B, (tx) => tx`delete from tenant_images`);
    await asTenant(B, (tx) => tx`update tenant_images set width = 1`);
    expect((await asTenant(A, (tx) => tx`select width from tenant_images`))[0]!.width).toBe(320);
    await expect(asTenant(B, (tx) => tx`insert into tenant_images (tenant_id, kind, data, width, height) values (${A}, 'cover', '\\x00', 1, 1)`)).rejects.toThrow();
  });

  it("askiya alinan salonun gorseli herkese acik adresten gorunmez", async () => {
    await admin`update tenants set status = 'suspended' where id = ${A}`;
    expect((await app`select * from public_tenant_image(${slugA}, 'logo')`).length).toBe(0);
    await admin`update tenants set status = 'active' where id = ${A}`;
  });
});
