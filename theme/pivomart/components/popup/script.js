/* Popup'lar: sayfaya yalnız kurallar gelir (#pm-popups). Uygun aday seçilir, tetikleyici beklenir; içerik ve CSS
 * o anda istenir (açılış hızını etkilemez). Sayfa başına en fazla bir popup. */
(function () {
	'use strict';
	var el = document.getElementById('pm-popups');
	if (!el) return;
	var C;
	try { C = JSON.parse(el.textContent); } catch (e) { return; }
	var ls = {
		get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
		set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* gizli sekme */ } }
	};
	var ss = {
		get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
		set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* */ } }
	};
	// İlk ziyaret: bu oturum "yeni ziyaretçi" sayılır.
	if (!ls.get('pm_seen')) { ls.set('pm_seen', String(Date.now())); ss.set('pm_new', '1'); }
	var isNew = ss.get('pm_new') === '1';
	var mobile = window.matchMedia('(max-width: 1023.98px)').matches;
	var member = document.body.classList.contains('logged-in');
	var now = Date.now() / 1000;

	function allowed(p) {
		if (p.start && now < p.start) return false;
		if (p.end && now >= p.end) return false;
		if (p.device === 'mobile' && !mobile) return false;
		if (p.device === 'desktop' && mobile) return false;
		if (p.audience === 'guest' && member) return false;
		if (p.audience === 'member' && !member) return false;
		if (p.visitor === 'new' && !isNew) return false;
		if (p.visitor === 'returning' && isNew) return false;
		if (ls.get('pm_pop_done_' + p.id)) return false; // abone oldu / kalıcı kapattı
		if (p.freq === 'session' && ss.get('pm_pop_' + p.id)) return false;
		if (p.freq === 'days' && (now - (parseInt(ls.get('pm_pop_' + p.id), 10) || 0)) < p.days * 86400) return false;
		return true;
	}

	var pick = null;
	for (var i = 0; i < C.list.length; i++) { if (allowed(C.list[i])) { pick = C.list[i]; break; } }
	if (!pick) return;

	function hit(k) {
		var url = C.rest + pick.id + '/hit';
		var body = new Blob([JSON.stringify({ k: k })], { type: 'application/json' });
		if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) {
			fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: k }), keepalive: true }).catch(function () {});
		}
	}

	var shown = false, last = null, root = null;
	function close() {
		if (!root) return;
		root.classList.remove('is-in');
		document.documentElement.classList.remove('pm-pop-lock');
		document.removeEventListener('keydown', onKey, true);
		if (pick.freq === 'once') ls.set('pm_pop_done_' + pick.id, '1');
		var r = root; root = null;
		setTimeout(function () { r.remove(); }, 250);
		if (last && last.focus) last.focus();
	}
	function onKey(e) {
		if (!root) return;
		if (e.key === 'Escape') { e.preventDefault(); close(); return; }
		if (e.key !== 'Tab') return;
		var f = root.querySelectorAll('a[href],button:not([disabled]),input:not([type=hidden]):not([tabindex="-1"]),select,textarea');
		if (!f.length) return;
		var a = f[0], z = f[f.length - 1];
		if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
		else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
	}
	function css() {
		return new Promise(function (ok) {
			if (document.getElementById('pm-pop-css')) return ok();
			var l = document.createElement('link');
			l.id = 'pm-pop-css'; l.rel = 'stylesheet'; l.href = C.css;
			l.onload = ok; l.onerror = ok;
			document.head.appendChild(l);
		});
	}

	function show() {
		if (shown) return;
		shown = true;
		Promise.all([fetch(C.rest + pick.id, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }), css()]).then(function (res) {
			var d = res[0];
			if (!d || !d.html) return;
			last = document.activeElement;
			root = document.createElement('div');
			root.className = 'pm-pop';
			root.innerHTML = '<div class="pm-pop__bg" data-pm-pop-close></div>' + d.html; // Sunucuda kaçışlı üretilir.
			document.body.appendChild(root);
			document.documentElement.classList.add('pm-pop-lock');
			void root.offsetWidth; root.classList.add('is-in'); // Yeniden akış sonrası: geçiş çizim döngüsüne bağlı kalmasın.
			var first = root.querySelector('input[type=email]') || root.querySelector('.pm-pop__cta') || root.querySelector('.pm-pop__x');
			if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 60);
			document.addEventListener('keydown', onKey, true);
			root.addEventListener('click', function (e) {
				if (e.target.closest('[data-pm-pop-close]')) { close(); return; }
				if (e.target.closest('[data-pm-pop-click]')) { hit('click'); if (pick.freq === 'once') ls.set('pm_pop_done_' + pick.id, '1'); }
			});
			var f = root.querySelector('[data-pm-popnl]');
			if (f) f.addEventListener('submit', subscribe);
			ss.set('pm_pop_' + pick.id, '1');
			if (pick.freq === 'days') ls.set('pm_pop_' + pick.id, String(Math.floor(Date.now() / 1000)));
			hit('view');
		}).catch(function () {});
	}

	function subscribe(e) {
		e.preventDefault();
		var f = e.currentTarget;
		var msg = f.querySelector('.pm-pop__msg');
		var email = f.querySelector('[name=email]').value.trim();
		var btn = f.querySelector('button');
		msg.className = 'pm-pop__msg is-err';
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = 'Geçerli bir e-posta adresi girin.'; return; }
		if (!f.querySelector('[name=consent]').checked) { msg.textContent = 'Devam etmek için onay kutusunu işaretleyin.'; return; }
		btn.disabled = true;
		fetch(C.nl, {
			method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: email, consent: true, popup: pick.id, website: f.querySelector('[name=website]').value })
		}).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); }).then(function (res) {
			btn.disabled = false;
			msg.className = 'pm-pop__msg ' + (res.ok ? 'is-ok' : 'is-err');
			msg.textContent = res.d.message || (window.PM && PM.cfg ? PM.cfg.i18n.error : 'Bir sorun oluştu.');
			if (!res.ok) return;
			ls.set('pm_pop_done_' + pick.id, '1');
			f.querySelector('.pm-pop__row').hidden = true;
			f.querySelector('.pm-pop__consent').hidden = true;
			if (res.d.coupon) {
				var box = document.createElement('div'); box.className = 'pm-pop__code';
				var code = document.createElement('strong'); code.textContent = res.d.coupon;
				var copy = document.createElement('button'); copy.type = 'button'; copy.className = 'pm-btn pm-btn--sm'; copy.textContent = 'Kopyala';
				copy.addEventListener('click', function () {
					if (navigator.clipboard) navigator.clipboard.writeText(res.d.coupon).then(function () { copy.textContent = 'Kopyalandı'; }).catch(function () {});
				});
				box.appendChild(code); box.appendChild(copy);
				f.appendChild(box);
			}
		}).catch(function () { btn.disabled = false; msg.textContent = 'Bir sorun oluştu, lütfen tekrar deneyin.'; });
	}

	function arm() {
		if (pick.trigger === 'delay') { setTimeout(show, pick.value * 1000); return; }
		if (pick.trigger === 'scroll') {
			var onScroll = function () {
				var h = document.documentElement.scrollHeight - window.innerHeight;
				if (h > 0 && window.scrollY / h * 100 >= pick.value) { window.removeEventListener('scroll', onScroll); show(); }
			};
			window.addEventListener('scroll', onScroll, { passive: true });
			return;
		}
		// Çıkış niyeti.
		var t0 = Date.now();
		if (!mobile) {
			document.addEventListener('mouseout', function onOut(ev) {
				if (!ev.relatedTarget && ev.clientY <= 0 && Date.now() - t0 > 5000) { document.removeEventListener('mouseout', onOut); show(); }
			});
			return;
		}
		var lastY = window.scrollY, lastT = Date.now();
		window.addEventListener('scroll', function onUp() {
			var y = window.scrollY, tt = Date.now();
			var h = document.documentElement.scrollHeight - window.innerHeight;
			var deep = h > 0 && y / h >= 0.3;
			var fast = (lastY - y) > 0 && (lastY - y) / Math.max(1, tt - lastT) > 1.2; // >1.2 px/ms yukarı
			lastY = y; lastT = tt;
			if (deep && fast && tt - t0 > 5000) { window.removeEventListener('scroll', onUp); show(); }
		}, { passive: true });
	}

	window.addEventListener('load', arm);
})();
