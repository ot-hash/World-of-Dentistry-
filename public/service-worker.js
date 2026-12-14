self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "Dental World";
  const isSupportNotification = String(payload.type || "").startsWith("support_ticket");
  const options = {
    body: payload.body || "لديك إشعار جديد.",
    icon: payload.icon || "/dental-world-icon.svg",
    badge: payload.badge || "/dental-world-icon.svg",
    dir: "rtl",
    lang: "ar",
    tag: payload.tag || undefined,
    renotify: Boolean(payload.renotify),
    // Ask supported mobile browsers to use their normal notification sound
    // and vibration pattern. The actual sound remains controlled by OS settings.
    silent: !isSupportNotification,
    vibrate: [180, 80, 180],
    data: { url: payload.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
