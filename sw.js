// 화면 파일만 저장합니다. 올린 파일과 목록은 저장하지 않습니다.
const C = "haru-sb-2";
const SHELL = ["./", "./app.js", "./config.js", "./icon-180.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("haru-sb-") && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then((x) => x.put(e.request, c))); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || Response.error())));
});
