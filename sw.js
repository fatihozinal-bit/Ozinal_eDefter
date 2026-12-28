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

// Ödeme bildirimi (destekleyen cihazda, kullanıcı açtıysa): sayfanın bu cihaza yazdığı listeye bakar, günü yaklaşanı haber verir.
// Liste: { days: [kaç gün önce…], list: [[gün, ad, tutar, kimlik]…], done: { kimlik|gün: haber verilen en yakın aşama } }. İnternete bir şey gitmez.
function hatirlat(degistir) {
  return new Promise(function (ver) {
    var r = indexedDB.open('edefter-cihaz');
    r.onupgradeneeded = function () { r.transaction.abort(); }; // depo yoksa boş depo açma
    r.onerror = function () { ver(null); };
    r.onsuccess = function () {
      var d = r.result, t, q, son = null; try { t = d.transaction('kv', 'readwrite'); } catch (e) { d.close(); return ver(null); }
      q = t.objectStore('kv').get('hatirlat');
      q.onsuccess = function () { if (q.result) { son = degistir(q.result); t.objectStore('kv').put(q.result, 'hatirlat'); } };
      t.oncomplete = t.onabort = function () { d.close(); ver(son); };
    };
  });
}
function odemeBildir() {
  var s = new Date(), gun = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  return hatirlat(function (x) {
    var yeni = [], kalan = {};
    (x.list || []).forEach(function (o) {
      var n = Math.round((Date.parse(o[0]) - gun) / 864e5), k = o[3] + '|' + o[0], a = x.days.filter(function (g) { return g >= n; }).sort(function (p, q) { return p - q; })[0], once = (x.done || {})[k];
      if (n < 0) return; if (once != null) kalan[k] = once;
      if (a != null && (once == null || a < once)) { kalan[k] = a; yeni.push([n, o[1], o[2]]); }
    });
    x.done = kalan; return yeni;
  }).then(function (l) {
    if (!l || !l.length) return;
    l.sort(function (a, b) { return a[0] - b[0]; });
    var ne = function (n) { return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : n + ' gün sonra'; }, saat = s.getHours();
    return self.registration.showNotification(l.length === 1 ? ne(l[0][0]) + ': ' + l[0][1] : l.length + ' ödeme yaklaşıyor', {
      body: l.length === 1 ? l[0][2] || 'Son ödeme günü' : l.slice(0, 5).map(function (x) { return ne(x[0]) + ' · ' + x[1] + (x[2] ? ' · ' + x[2] : ''); }).join('\n') + (l.length > 5 ? '\nve ' + (l.length - 5) + ' ödeme daha' : ''),
      icon: 'simge/simge-192.png', tag: 'odemeler', renotify: true, silent: saat < 8 || saat >= 22, lang: 'tr' });
  });
}
self.addEventListener('periodicsync', function (e) { if (e.tag === 'odemeler') e.waitUntil(odemeBildir()); });
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    var c = l[0]; if (!c) return self.clients.openWindow('./?ac=payments');
    c.postMessage({ ac: 'payments' }); return c.focus();
  }));
});
