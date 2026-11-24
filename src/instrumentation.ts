import type { Instrumentation } from "next";

/**
 * Next.js'in yakalanmamis sunucu hatalari icin kancasi: sayfa/route/aksiyon render'inda firlayan
 * her hata yonetici panelindeki Hatalar sayfasina dusser. (Aksiyon sarmalayicisinin yakaladiklari
 * buraya gelmez; onlar "action.unexpected" olarak ayrica kaydedilir.)
 * Sayfa yolu yerine route kalibi (/randevum/[token]) kaydedilir: jeton/kisisel veri log'a girmez.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logEvent } = await import("./lib/logger");
  const { scrubPath } = await import("./lib/error-catalog");
  await logEvent({
    code: "server.unhandled",
    source: context.routeType ?? "sunucu",
    error: err,
    detail: {
      sayfa: context.routePath ?? scrubPath(request.path),
      yontem: request.method,
      tur: context.routerKind,
      kaynak: context.renderSource ?? null,
      digest: (err as { digest?: string })?.digest ?? null,
    },
  });
};
