// Service worker: push bildirimlerini gosterir ve tiklaninca paneli acar.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = { title: "Berber Randevu", body: "Yeni bildirim", url: "/panel" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    /* gecersiz yuk */
  }
  // Sadece kendi sitemize yonlendir ("//baska-site.com" ve "/\baska-site.com" baska siteye gider: reddet)
  const url = typeof data.url === "string" && /^\/(?![/\\])/.test(data.url) ? data.url : "/panel";
  event.waitUntil(
    self.registration.showNotification(String(data.title).slice(0, 100), {
      body: String(data.body).slice(0, 300),
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: data.tag,
      data: { url },
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/panel";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
