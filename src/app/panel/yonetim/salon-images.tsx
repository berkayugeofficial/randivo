"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ImagePlus, LoaderCircle, Scissors, Trash2 } from "lucide-react";

type Img = { url: string } | undefined;
const MAX = 8 * 1024 * 1024;

/** Yonetim > Salon bilgileri: kapak fotografi ve logo yukleme */
export function SalonImagesEditor({ cover, logo }: { cover: Img; logo: Img }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
      <Uploader kind="cover" label="Kapak fotoğrafı" hint="Salonunuzun içinden geniş bir fotoğraf. Randevu sayfasının en üstünde görünür." img={cover} />
      <Uploader kind="logo" label="Logo" hint="Randevu sayfasında ve panelde salon adının yanında." img={logo} />
    </div>
  );
}

function Uploader({ kind, label, hint, img }: { kind: "cover" | "logo"; label: string; hint: string; img: Img }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(init: RequestInit, url = "/api/salon-gorsel") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "İşlem yapılamadı");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "İşlem yapılamadı");
    } finally {
      setBusy(false);
    }
  }

  function upload(file: File) {
    if (file.size > MAX) return setError("Fotoğraf çok büyük (en fazla 8 MB).");
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", file);
    void send({ method: "POST", body: fd });
  }

  const isCover = kind === "cover";
  return (
    <div className={clsx(!isCover && "w-40 sm:w-44")}>
      <p className="label">{label}</p>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className={clsx(
          "group relative flex w-full items-center justify-center overflow-hidden border border-dashed border-line-strong bg-surface-2 transition hover:border-brand",
          isCover ? "aspect-[16/7] rounded-2xl" : "aspect-square rounded-2xl",
          img && "border-solid",
        )}
        aria-label={img ? `${label} değiştir` : `${label} yükle`}
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img.url} alt="" className={clsx("size-full", isCover ? "object-cover" : "object-contain p-3 bg-white")} />
        ) : (
          <span className="flex flex-col items-center gap-1.5 px-3 text-center text-[13px] text-fg-3">
            {isCover ? <ImagePlus className="size-6" /> : <Scissors className="size-6" />}
            Fotoğraf seç
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-surface/70"><LoaderCircle className="size-6 animate-spin" /></span>
        )}
        {img && !busy && (
          <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1.5 text-center text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
            Değiştir
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }}
      />
      {error ? <p className="mt-1.5 text-xs text-bad">{error}</p> : <p className="hint">{hint}</p>}
      {img && !busy && (
        <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs text-fg-3 hover:text-bad"
          onClick={() => { if (confirm(`${label} kaldırılsın mı?`)) void send({ method: "DELETE" }, `/api/salon-gorsel?kind=${kind}`); }}>
          <Trash2 className="size-3.5" />Kaldır
        </button>
      )}
    </div>
  );
}
