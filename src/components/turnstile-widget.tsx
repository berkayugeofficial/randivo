"use client";
import { useEffect, useRef } from "react";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: Turnstile }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;

function loadScript(nonce?: string) {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    if (nonce) s.nonce = nonce;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("turnstile yuklenemedi")); };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Cloudflare Turnstile kutusu. Formun icine gizli "cf-turnstile-response" alani ekler.
 * Jeton tek kullanimlik: form gonderildikten hemen sonra yenilenir (hata alip tekrar denerken eski jeton kalmasin).
 */
export function TurnstileWidget({ siteKey, nonce }: { siteKey: string; nonce?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | undefined;
    let cancelled = false;
    const form = ref.current?.closest("form");
    const onSubmit = () => setTimeout(() => { if (id) window.turnstile?.reset(id); }, 0);
    loadScript(nonce)
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        id = window.turnstile.render(ref.current, { sitekey: siteKey, theme: "auto", language: "tr", size: "flexible" });
        form?.addEventListener("submit", onSubmit);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      form?.removeEventListener("submit", onSubmit);
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, nonce]);
  return <div ref={ref} className="min-h-[65px]" />;
}
