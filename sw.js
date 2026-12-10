/* Service Worker: يخلي التطبيق يشتغل من غير إنترنت.
   لما تعدّل أي ملف، غيّر رقم الإصدار ده علشان الأجهزة تاخد التحديث. */
const VERSION = "dss-v39";
const ASSETS = [
  "./", "./index.html", "./styles.css", "./app.js", "./admin.js", "./ohda.js", "./msgs.js", "./wk.js", "./bus.js", "./live.js", "./owner.js", "./sec.js", "./go.html", "./manifest.webmanifest",
  "./vendor/html2canvas.min.js", "./vendor/xlsx.mini.min.js", "./vendor/qrcode.js", "./vendor/jsQR.js",
  "./icons/logo.png", "./icons/icon-192.png", "./icons/icon-512.png",
  "./icons/maskable-192.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png",
  "./fonts/cairo-arabic-400-normal.woff2", "./fonts/cairo-arabic-700-normal.woff2", "./fonts/cairo-arabic-800-normal.woff2",
  "./fonts/cairo-latin-400-normal.woff2", "./fonts/cairo-latin-700-normal.woff2", "./fonts/cairo-latin-800-normal.woff2",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // الصفحة: من النت الأول (علشان التحديثات) ولو مفيش نت من الكاش
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request).then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put("./index.html", copy)); }
        return r;
      })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }
  // أكواد التطبيق (js/css): من النت الأول علشان الصفحة والكود يبقوا نفس النسخة، ولو مفيش نت من الكاش
  const path = new URL(e.request.url).pathname;
  if (/\.(js|css|html)$/.test(path)) {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // باقي الملفات (صور وخطوط): من الكاش الأول
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});

// 🔔 إشعارات الويب (صاحب الشركة على الآيفون)
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: "DSS حضور", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "DSS حضور", { body: d.body || "", tag: d.tag || undefined, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ("focus" in c) { c.navigate ? c.navigate(url).catch(() => {}) : 0; return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
