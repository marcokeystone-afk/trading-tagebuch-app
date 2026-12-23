// Hält die Programmdateien für den Betrieb ohne Internet bereit. Nur eigene Zwischenspeicher werden aufgeräumt, nie die von MM Racing.
const PREFIX = 'tagebuch333-', CACHE = PREFIX + '0.32.0';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/core.js', 'js/sample.js', 'js/lage.js', 'js/zonen.js', 'js/gruppe.js', 'js/warnungen.js', 'js/wache.js', 'js/frueher.js', 'js/prognose.js', 'js/eulerpool.js', 'js/verhalten.js', 'js/bericht.js', 'js/vorlesen.js', 'js/stimme.js', 'js/frage.js', 'js/direkt.js', 'js/aufnahme.js', 'js/ausstieg.js', 'js/regeltest.js', 'js/bilder.js', 'js/konto.js', 'js/charts.js', 'js/abgleich.js', 'js/unterwegs.js', 'js/dienst.js', 'js/app.js', 'js/scan.js', 'js/jsqr.js', 'js/lightweight-charts.standalone.production.js', 'fonts/geist.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !new URL(e.request.url).search) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || c.match('index.html')))));
});
// Meldungen vom Dienst unterwegs (dienst/push.mjs). Neuere iPhones zeigen sie selbst an, ältere über diesen Weg. Jede muss sichtbar werden, sonst nimmt das iPhone die Erlaubnis zurück.
self.addEventListener('push', e => { let n = {}; try { n = e.data.json().notification || {}; } catch { /* ohne Inhalt */ } e.waitUntil(self.registration.showNotification(n.title || 'Trading-Tagebuch', { body: n.body || 'Öffne das Tagebuch.', icon: 'icons/icon-192.png', lang: 'de' })); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => (l[0] ? l[0].focus() : self.clients.openWindow('./#heute')))); });
