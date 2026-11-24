"use client";
import { useState } from "react";
import clsx from "clsx";
import { Check, Copy } from "lucide-react";

/** Metni panoya kopyalar (baglanti paylasimi icin). */
export function CopyButton({ text, label = "Kopyala", className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={clsx("btn btn-secondary", className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Bağlantıyı kopyalayın:", text);
        }
      }}
    >
      {copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
      {copied ? "Kopyalandı" : label}
    </button>
  );
}
