import { NextResponse, type NextRequest } from "next/server";
import { ipFromHeaders } from "./lib/client-ip";
import { ipAllowed, parseAllowList } from "./lib/ip-allow";

const isProd = process.env.NODE_ENV === "production";
const SESSION_COOKIE = isProd ? "__Host-sid" : "sid";

/**
 * Her istekte:
 *  1) Nonce tabanli Content-Security-Policy (XSS'e karsi; sadece bu nonce'u tasiyan scriptler calisir)
 *  2) Panel icin hizli oturum kontrolu (asil dogrulama sunucu tarafinda requireUser ile yapilir)
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // www.randivo.tr -> randivo.tr (tek adres: cerezler, arama motoru ve paylasilan linkler icin)
  const host = req.headers.get("host") ?? "";
  if (isProd && host.startsWith("www.")) {
    return NextResponse.redirect(`https://${host.slice(4)}${pathname}${req.nextUrl.search}`, 308);
  }

  // Yonetici paneli IP kisiti (ADMIN_ALLOWED_IPS): izinli degilse panel hic yokmus gibi 404
  if (pathname === "/yonetici" || pathname.startsWith("/yonetici/")) {
    const allow = parseAllowList(process.env.ADMIN_ALLOWED_IPS);
    if (allow.length && !ipAllowed(ipFromHeaders(req.headers), allow)) {
      return new NextResponse("Not Found", { status: 404, headers: { "Content-Type": "text/plain" } });
    }
  }

  if (pathname.startsWith("/panel") && !req.cookies.get(SESSION_COOKIE)) {
    const url = req.nextUrl.clone();
    url.pathname = "/giris";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? "" : " 'unsafe-eval'"}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    // Bot korumasi (Cloudflare Turnstile) kutusu bir iframe icinde calisir
    `frame-src https://challenges.cloudflare.com`,
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|_next/static|_next/image|favicon.ico|sw.js|icon|manifest.webmanifest).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }],
    },
  ],
};
