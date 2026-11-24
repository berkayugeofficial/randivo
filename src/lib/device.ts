// Oturum listesinde gosterilecek kisa cihaz adi (saf fonksiyon): "Chrome · Windows", "Safari · iPhone"

export function deviceLabel(ua: string | null | undefined): string {
  const s = ua ?? "";
  if (!s) return "Bilinmeyen cihaz";
  const browser =
    /Edg\//.test(s) ? "Edge"
    : /OPR\/|Opera/.test(s) ? "Opera"
    : /SamsungBrowser/.test(s) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(s) ? "Firefox"
    : /Chrome\/|CriOS/.test(s) ? "Chrome"
    : /Safari\//.test(s) ? "Safari"
    : "Tarayıcı";
  const os =
    /iPhone/.test(s) ? "iPhone"
    : /iPad/.test(s) ? "iPad"
    : /Android/.test(s) ? "Android"
    : /Windows/.test(s) ? "Windows"
    : /Mac OS X|Macintosh/.test(s) ? "Mac"
    : /Linux/.test(s) ? "Linux"
    : null;
  return os ? `${browser} · ${os}` : browser;
}
