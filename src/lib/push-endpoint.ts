/**
 * Push aboneligi adresi sadece bilinen tarayici push servislerinden olabilir.
 * Aksi halde sunucu, istemcinin verdigi herhangi bir adrese istek atar (SSRF: ic aga/servislere istek).
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Android, Opera, Samsung
  /^android\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari / iOS
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge (WNS)
];

export function isAllowedPushEndpoint(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  return PUSH_HOSTS.some((re) => re.test(u.hostname.toLowerCase()));
}
