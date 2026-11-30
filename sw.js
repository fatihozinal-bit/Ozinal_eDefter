// eDefter — uygulama kabuğu önbelleği (2026-11-30 08:52). Ağ önce: internet varken her zaman son sürüm açılır,
// bağlantı yoksa son açılan sürüm gösterilir. Veri (Supabase), yazı tipleri ve kütüphaneler önbelleğe girmez.
var ONBELLEK = 'edefter-kabuk-v1';
var KABUK = ['./', './index.html', './manifest.webmanifest', './simge/simge-192.png', './simge/apple-touch-icon.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(ONBELLEK).then(function (c) { return c.addAll(KABUK); }).catch(function () {}).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (a) { return Promise.all(a.filter(function (k) { return k.indexOf('edefter-kabuk-') === 0 && k !== ONBELLEK; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url); if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (r) {
    if (r && r.ok) { var k = r.clone(); caches.open(ONBELLEK).then(function (c) { c.put(req.mode === 'navigate' ? './index.html' : req, k); }); }
    return r;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined) || Response.error(); }); }));
});
