"use client";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Bell, BellOff, BellRing, LoaderCircle } from "lucide-react";

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "unsupported" | "denied" | "off" | "on" | "busy";

/**
 * Bu cihazda anlik bildirim aboneligini acar/kapatir.
 * iPhone'da uygulama once "Ana Ekrana Ekle" ile kurulmus olmalidir.
 */
export function PushToggle({ vapidKey, variant = "icon" }: { vapidKey: string; variant?: "icon" | "row" }) {
  const [state, setState] = useState<State>("busy");

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !vapidKey) return setState("unsupported");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      if (Notification.permission === "denied") return setState("denied");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [vapidKey]);

  async function enable() {
    setState("busy");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidKey) });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error("kayit basarisiz");
      setState("on");
    } catch {
      setState("off");
    }
  }

  async function disable() {
    setState("busy");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe();
    }
    setState("off");
  }

  if (state === "unsupported") return null;
  const meta = {
    on: { label: "Bildirimler açık", Icon: BellRing },
    off: { label: "Bildirimleri aç", Icon: Bell },
    denied: { label: "Bildirim engelli", Icon: BellOff },
    busy: { label: "Bildirimler", Icon: LoaderCircle },
  }[state];
  const title = state === "denied" ? "Tarayıcı ayarlarından bu site için bildirim iznini açın" : meta.label;
  const onClick = state === "on" ? disable : enable;
  const disabled = state === "busy" || state === "denied";

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={title}
        className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-fg-2 transition hover:bg-surface-2 hover:text-fg disabled:opacity-60"
      >
        <meta.Icon className={clsx("size-[18px]", state === "on" ? "text-ok" : "text-fg-3", state === "busy" && "animate-spin")} />
        <span className="flex-1 text-left">{meta.label}</span>
        {state === "on" && <span className="size-2 rounded-full bg-ok" aria-hidden />}
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-label={title} className="icon-btn relative disabled:opacity-60">
      <meta.Icon className={clsx("size-5", state === "on" && "text-ok", state === "busy" && "animate-spin")} />
      {state === "off" && <span className="absolute top-2 right-2 size-2 rounded-full bg-brand ring-2 ring-bg" aria-hidden />}
    </button>
  );
}
