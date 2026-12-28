// eDefter — uygulama kabuğu önbelleği. Sayfa ağdan alınır: internet varken her zaman son sürüm açılır; bağlantı yoksa ya da
// sayfa 3,5 saniyede gelmezse son açılan sürüm gösterilir (yenisi arkadan iner). Kütüphane ve yazı tipleri sürüm adlı olduğu
// için önbellekten gelir. Veri (Supabase) önbelleğe girmez.
var ONBELLEK = 'edefter-kabuk-v2';
var KABUK = ['./', './index.html', './manifest.webmanifest', './simge/simge-192.png', './simge/apple-touch-icon.png', './kutuphane/chart-4.4.1.js', './kutuphane/supabase-2.45.4.js',
  './yazi/inter-latin.woff2', './yazi/inter-latin-ext.woff2', './yazi/space-grotesk-latin.woff2', './yazi/space-grotesk-latin-ext.woff2', './yazi/Inter-400.ttf', './yazi/Inter-700.ttf'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(ONBELLEK).then(function (c) { return Promise.all(KABUK.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (a) { return Promise.all(a.filter(function (k) { return k.indexOf('edefter-kabuk-') === 0 && k !== ONBELLEK; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url); if (url.origin !== self.location.origin) return;
  var sayfa = req.mode === 'navigate', ad = sayfa ? './index.html' : req;
  var eski = function () { return caches.open(ONBELLEK).then(function (c) { return c.match(ad, { ignoreSearch: true }); }).catch(function () {}); };
  var yeni = function () {
    return fetch(req).then(function (r) {
      if (!r || !r.ok) return r;
      var k = r.clone(); return caches.open(ONBELLEK).then(function (c) { return c.put(ad, k); }).catch(function () {}).then(function () { return r; });
    });
  };
  if (/\/(kutuphane|yazi)\//.test(url.pathname)) { e.respondWith(eski().then(function (r) { return r || yeni(); })); return; }
  var ag = yeni(); e.waitUntil(ag.catch(function () {})); // geç gelen yanıt da önbelleğe girsin
  if (!sayfa) { e.respondWith(ag.catch(function () { return eski().then(function (r) { return r || Response.error(); }); })); return; }
  e.respondWith(new Promise(function (ver) {
    var t = setTimeout(function () { eski().then(function (r) { if (r) ver(r); }); }, 3500);
    ag.then(function (r) { clearTimeout(t); if (r.status < 500) return ver(r); return eski().then(function (x) { ver(x || r); }); },
      function () { clearTimeout(t); eski().then(function (r) { ver(r || Response.error()); }); });
  }));
});
