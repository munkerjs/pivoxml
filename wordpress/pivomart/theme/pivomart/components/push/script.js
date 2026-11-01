/* PWA + bildirim izni. Sayfa yüklendikten sonra boşta çalışır (ilk açılışı yavaşlatmaz).
 * Tarayıcının izin penceresi yalnız müşteri kutuda "Evet" derse açılır (Chrome sessiz mod cezası olmasın). */
(function () {
	'use strict';
	var P = (window.PMCFG || {}).push;
	if (!P || !('serviceWorker' in navigator)) return;
	var store = {
		get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
		set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* gizli sekme */ } }
	};
	var body = document.body.classList;
	var quiet = body.contains('woocommerce-cart') || body.contains('woocommerce-checkout');
	var views = (parseInt(store.get('pm_pv'), 10) || 0) + 1;
	store.set('pm_pv', String(views));
	var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

	/* Panel metni (Pivomart → Metinler); kayıt yoksa eski metin, yönetici boşalttıysa ''. */
	function tx(k, fb) {
		var t = (window.PMCFG || {}).t;
		return t && Object.prototype.hasOwnProperty.call(t, k) ? t[k] : fb;
	}

	function key(b64) {
		var s = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
		var raw = atob(s), out = new Uint8Array(raw.length);
		for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
		return out;
	}

	function save(sub) {
		var j = sub.toJSON();
		return fetch(P.rest + 'subscribe', {
			method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, device: window.matchMedia('(max-width: 1023.98px)').matches ? 'mobile' : 'desktop' })
		});
	}

	function subscribe(reg) {
		return reg.pushManager.getSubscription().then(function (sub) {
			return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(P.key) });
		}).then(save);
	}

	function snoozed() {
		var t = parseInt(store.get('pm_push_no'), 10) || 0;
		return t && Date.now() - t < P.snooze * 864e5;
	}

	function card(title, text, yes, no, onYes) {
		var el = document.createElement('div');
		el.className = 'pm-push';
		el.setAttribute('role', 'dialog');
		el.setAttribute('aria-live', 'polite');
		el.setAttribute('aria-label', title);
		var h = document.createElement('strong'); h.className = 'pm-push__t'; h.textContent = title;
		var p = document.createElement('p'); p.className = 'pm-push__d'; p.textContent = text;
		var row = document.createElement('div'); row.className = 'pm-push__row';
		var close = function () { el.classList.remove('is-in'); setTimeout(function () { el.remove(); }, 250); };
		var later = function () { store.set('pm_push_no', String(Date.now())); close(); };
		if (no) {
			var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'pm-btn pm-btn--ghost pm-btn--sm'; b2.textContent = no;
			b2.addEventListener('click', later); row.appendChild(b2);
		}
		if (yes) {
			var b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'pm-btn pm-btn--primary pm-btn--sm'; b1.textContent = yes;
			b1.addEventListener('click', function () { close(); onYes(); }); row.appendChild(b1);
		}
		var x = document.createElement('button'); x.type = 'button'; x.className = 'pm-push__x'; x.setAttribute('aria-label', tx('pwa_close', 'Kapat')); x.textContent = '×';
		x.addEventListener('click', later);
		el.appendChild(x); el.appendChild(h); el.appendChild(p); el.appendChild(row);
		document.body.appendChild(el);
		void el.offsetWidth; el.classList.add('is-in');
	}

	function ask(reg) {
		if (!P.on || quiet || snoozed() || views < P.views) return;
		var supported = 'Notification' in window && 'PushManager' in window;
		if (!supported) {
			// iPhone/iPad: bildirim yalnız ana ekrana eklenmiş uygulamada çalışır (Apple kuralı).
			var hint = tx('pwa_ios_hint', 'Bildirim almak için: Safari\'de Paylaş düğmesine dokunun → "Ana Ekrana Ekle". Uygulamayı açınca izin vermeniz yeterli.');
			if (ios && !standalone && P.ios && hint) {
				setTimeout(function () {
					card(P.title, hint, '', tx('pwa_ok', 'Tamam'), function () {});
				}, P.delay * 1000);
			}
			return;
		}
		if (Notification.permission === 'granted') { subscribe(reg).catch(function () {}); return; }
		if (Notification.permission === 'denied') return;
		setTimeout(function () {
			card(P.title, P.text, P.yes, P.no, function () {
				Notification.requestPermission().then(function (perm) {
					if (perm !== 'granted') { store.set('pm_push_no', String(Date.now())); return; }
					subscribe(reg).then(function () { var m = tx('pwa_on_toast', 'Bildirimler açıldı'); if (m && window.PM && PM.toast) PM.toast(m); }).catch(function () {});
				});
			});
		}, P.delay * 1000);
	}

	// Gizlilik ve izinler ekranı için: PM.push.state() → 'on' | 'off' | 'blocked' | 'unsupported'; on(); off().
	window.PM = window.PM || {};
	PM.push = {
		state: function () {
			if (!P.on || !('Notification' in window) || !('PushManager' in window)) return Promise.resolve('unsupported');
			if (Notification.permission === 'denied') return Promise.resolve('blocked');
			return navigator.serviceWorker.getRegistration('/').then(function (reg) {
				return reg ? reg.pushManager.getSubscription() : null;
			}).then(function (sub) { return sub && Notification.permission === 'granted' ? 'on' : 'off'; });
		},
		on: function () {
			return Notification.requestPermission().then(function (perm) {
				if (perm !== 'granted') throw new Error('izin yok');
				return navigator.serviceWorker.register(P.sw, { scope: '/' }).then(function () { return navigator.serviceWorker.ready; }).then(subscribe);
			});
		},
		off: function () {
			store.set('pm_push_no', String(Date.now()));
			return navigator.serviceWorker.getRegistration('/').then(function (reg) {
				return reg ? reg.pushManager.getSubscription() : null;
			}).then(function (sub) {
				if (!sub) return;
				var ep = sub.endpoint;
				return sub.unsubscribe().then(function () {
					return fetch(P.rest + 'unsubscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: ep }) });
				});
			});
		}
	};

	function start() {
		navigator.serviceWorker.register(P.sw, { scope: '/' }).then(function (reg) {
			return navigator.serviceWorker.ready.then(function () { ask(reg); });
		}).catch(function () { /* https değil ya da engellendi */ });
	}
	window.addEventListener('load', function () {
		(window.requestIdleCallback || function (f) { setTimeout(f, 2000); })(start, { timeout: 5000 });
	});
})();
