"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Sunucudan gelen olaylari (SSE) dinler; randevu degisince sayfayi tazeler. */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry = 1000;
    const connect = () => {
      es = new EventSource("/api/events");
      es.addEventListener("appointments", () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 300);
      });
      es.onopen = () => (retry = 1000);
      es.onerror = () => {
        es?.close();
        setTimeout(connect, retry);
        retry = Math.min(retry * 2, 30000);
      };
    };
    connect();
    return () => {
      clearTimeout(timer);
      es?.close();
    };
  }, [router]);
  return null;
}
