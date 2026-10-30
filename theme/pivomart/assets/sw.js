/* Pivomart servis çalışanı (/pm-sw.js). self.PMSW sunucuda başa eklenir.
 * Sayfalar önbelleklenmez (fiyat, stok, sepet her zaman güncel). Yalnız tema dosyaları (sürümlü adres) ve
 * çevrimdışı sayfa saklanır. Bildirim gösterir, tıklanınca sayfayı açar ve tıklamayı sayar. */
'use strict';
var CACHE = 'pm-' + self.PMSW.v;

self.addEventListener('install', function (e) {
	e.waitUntil(caches.open(CACHE).then(function (c) { return c.add(new Request(self.PMSW.offline, { cache: 'reload' })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
	e.waitUntil(caches.keys().then(function (keys) {
		return Promise.all(keys.filter(function (k) { return k.indexOf('pm-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
	}).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
	var req = e.request;
	if (req.method !== 'GET') return;
	var url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	// Sayfa gezinmesi: her zaman ağdan; bağlantı yoksa çevrimdışı sayfası.
	if (req.mode === 'navigate') {
		e.respondWith(fetch(req).catch(function () { return caches.match(self.PMSW.offline); }));
		return;
	}
	// Tema dosyaları (CSS/JS/yazı tipi/ikon; adresleri sürümlü): önce önbellek.
	if (url.pathname.indexOf(self.PMSW.assets) === 0) {
		e.respondWith(caches.open(CACHE).then(function (c) {
			return c.match(req).then(function (hit) {
				return hit || fetch(req).then(function (res) { if (res.ok) c.put(req, res.clone()); return res; });
			});
		}));
	}
});

self.addEventListener('push', function (e) {
	var d = {};
	try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: e.data ? e.data.text() : '' }; }
	var opts = { body: d.body || '', icon: d.icon || self.PMSW.icon || undefined, badge: d.icon || undefined, data: { url: d.url || '/', id: d.id || 0 }, tag: 'pm-' + (d.id || 0) };
	if (d.image) opts.image = d.image;
	e.waitUntil(self.registration.showNotification(d.title || 'Yeni kampanya', opts));
});

self.addEventListener('notificationclick', function (e) {
	e.notification.close();
	var data = e.notification.data || {};
	var url = data.url || '/';
	var count = data.id ? fetch(self.PMSW.click + data.id, { method: 'POST', credentials: 'same-origin' }).catch(function () {}) : Promise.resolve();
	e.waitUntil(Promise.all([count, self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
		for (var i = 0; i < list.length; i++) {
			if (list[i].url === url && 'focus' in list[i]) return list[i].focus();
		}
		return self.clients.openWindow(url);
	})]));
});
