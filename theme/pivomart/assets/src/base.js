/* Pivomart temel JS: olay delegasyonu, çekmeceler, bileşen başlatıcı, toast, sepet durumu, AJAX yardımcıları.
   jQuery'ye bağımlı değildir. Kullanıcı/ürün verisi DOM'a yalnız textContent ile yazılır. */
(function () {
	'use strict';
	var CFG = window.PMCFG || {};
	var PM = (window.PM = window.PM || {});
	PM.c = PM.c || {};
	PM.cfg = CFG;

	PM.on = function (type, selector, fn, opts) {
		document.addEventListener(type, function (e) {
			var el = e.target.closest ? e.target.closest(selector) : null;
			if (el) fn(e, el);
		}, opts || false);
	};

	PM.emit = function (name, detail) {
		document.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
	};

	PM.cookie = function (name) {
		var m = document.cookie.match('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)');
		return m ? decodeURIComponent(m[1]) : '';
	};

	PM.wcAjax = function (endpoint) {
		return (CFG.wcAjax || '/?wc-ajax=%%endpoint%%').replace('%%endpoint%%', endpoint);
	};

	PM.post = function (url, data) {
		var body = data instanceof FormData ? data : new URLSearchParams(data || {});
		return fetch(url, { method: 'POST', body: body, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
			.then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
	};

	PM.fetchDoc = function (url) {
		return fetch(url, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
			.then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
			.then(function (html) { return new DOMParser().parseFromString(html, 'text/html'); });
	};

	PM.withParam = function (url, key, val) {
		var u = new URL(url, location.href);
		u.searchParams.set(key, val);
		return u.toString();
	};

	PM.icon = function (name, cls) {
		var ns = 'http://www.w3.org/2000/svg';
		var svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('class', cls || 'pm-ic');
		svg.setAttribute('aria-hidden', 'true');
		var use = document.createElementNS(ns, 'use');
		use.setAttribute('href', (CFG.icons || '') + '#' + name);
		svg.appendChild(use);
		return svg;
	};

	PM.el = function (tag, attrs, text) {
		var el = document.createElement(tag);
		if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) {
			if (k === 'class') el.className = attrs[k]; else el.setAttribute(k, attrs[k]);
		}
		if (text != null) el.textContent = text;
		return el;
	};

	/* Toast */
	PM.toast = function (msg, type) {
		var wrap = document.querySelector('.pm-toasts');
		if (!wrap) { wrap = PM.el('div', { class: 'pm-toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(wrap); }
		var t = PM.el('div', { class: 'pm-toast' + (type === 'error' ? ' pm-toast--error' : '') });
		t.appendChild(PM.icon(type === 'error' ? 'alert-circle' : 'circle-check'));
		t.appendChild(PM.el('span', null, msg));
		wrap.appendChild(t);
		setTimeout(function () { t.remove(); }, 3200);
	};

	/* Çekmeceler: [data-pm-open="id"] açar, [data-pm-close] kapatır; Esc, kaplama, odak tuzağı. */
	var openDrawer = null, lastFocus = null;
	var overlay = function () {
		var o = document.querySelector('.pm-overlay');
		if (!o) { o = PM.el('div', { class: 'pm-overlay', 'data-pm-close': '' }); document.body.appendChild(o); }
		return o;
	};
	PM.open = function (id) {
		var d = document.getElementById('pm-drawer-' + id);
		if (!d) return false;
		if (openDrawer && openDrawer !== d) PM.close();
		lastFocus = document.activeElement;
		openDrawer = d;
		d.classList.add('is-open');
		d.removeAttribute('aria-hidden');
		overlay().classList.add('is-open');
		document.documentElement.classList.add('pm-lock');
		var f = d.querySelector('[autofocus], button, a, input, select');
		if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 50);
		PM.emit('pm:drawer-open', { id: id });
		return true;
	};
	PM.close = function () {
		if (!openDrawer) return;
		openDrawer.classList.remove('is-open');
		openDrawer.setAttribute('aria-hidden', 'true');
		overlay().classList.remove('is-open');
		document.documentElement.classList.remove('pm-lock');
		openDrawer = null;
		if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
	};
	PM.on('click', '[data-pm-open]', function (e, el) {
		if (PM.open(el.getAttribute('data-pm-open'))) e.preventDefault();
	});
	PM.on('click', '[data-pm-close]', function (e) { e.preventDefault(); PM.close(); });
	document.addEventListener('keydown', function (e) {
		if (!openDrawer) return;
		if (e.key === 'Escape') { PM.close(); return; }
		if (e.key !== 'Tab') return;
		var f = openDrawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
		if (!f.length) return;
		var first = f[0], last = f[f.length - 1];
		if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
		else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
	});

	/* Bileşen başlatıcı: [data-pm-c="id"] görünür olunca PM.c[id](el) bir kez çalışır. */
	var started = new WeakSet();
	var start = function (el) {
		if (started.has(el)) return;
		var fn = PM.c[el.getAttribute('data-pm-c')];
		if (typeof fn !== 'function') return;
		started.add(el);
		try { fn(el); } catch (err) { if (window.console) console.error(err); }
	};
	var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
		entries.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); start(en.target); } });
	}, { rootMargin: '200px' }) : null;
	PM.scan = function (root) {
		(root || document).querySelectorAll('[data-pm-c]').forEach(function (el) {
			if (el.hasAttribute('data-pm-eager') || !io) start(el); else io.observe(el);
		});
	};

	/* Sepet durumu: sepet hash'i çereziyle sessionStorage'da önbelleklenir; boş sepette hiç istek atılmaz. */
	PM.cart = { count: 0, data: null };
	var setCounts = function (kind, n) {
		document.querySelectorAll('[data-pm-count="' + kind + '"]').forEach(function (el) {
			el.textContent = n > 99 ? '99+' : String(n);
			el.setAttribute('data-n', String(n));
		});
	};
	PM.setCounts = setCounts;
	PM.refreshCart = function (force) {
		var hash = PM.cookie('woocommerce_cart_hash');
		if (!PM.cookie('woocommerce_items_in_cart') && !force) {
			PM.cart = { count: 0, data: null };
			setCounts('cart', 0);
			PM.emit('pm:cart', PM.cart);
			return Promise.resolve(PM.cart);
		}
		var key = 'pm_cart_' + hash;
		if (!force && hash) {
			try {
				var hit = sessionStorage.getItem(key);
				if (hit) { var d = JSON.parse(hit); PM.cart = { count: d.count, data: d }; setCounts('cart', d.count); PM.emit('pm:cart', PM.cart); return Promise.resolve(PM.cart); }
			} catch (e) { /* özel mod */ }
		}
		return PM.post(PM.wcAjax('pm_mini_cart'), {}).then(function (d) {
			PM.cart = { count: d.count || 0, data: d };
			setCounts('cart', PM.cart.count);
			try { if (d.hash) sessionStorage.setItem('pm_cart_' + d.hash, JSON.stringify(d)); } catch (e) { /* yok say */ }
			PM.emit('pm:cart', PM.cart);
			return PM.cart;
		}).catch(function () { return PM.cart; });
	};

	/* Liste sayfalarında basit ürün için sayfa yenilenmeden sepete ekleme (Woo'nun standart add_to_cart ucu). */
	PM.on('click', '.add_to_cart_button.ajax_add_to_cart', function (e, btn) {
		if (!btn.getAttribute('data-product_id')) return;
		e.preventDefault();
		btn.setAttribute('aria-busy', 'true');
		var data = {};
		Array.prototype.forEach.call(btn.attributes, function (a) {
			if (a.name.indexOf('data-') === 0 && a.name !== 'data-pm-c') data[a.name.slice(5)] = a.value;
		});
		PM.post(PM.wcAjax('add_to_cart'), data).then(function (res) {
			btn.removeAttribute('aria-busy');
			if (!res || res.error) {
				if (res && res.product_url) { location.href = res.product_url; return; }
				PM.toast(CFG.i18n ? CFG.i18n.error : 'Hata', 'error');
				return;
			}
			btn.classList.add('added');
			if (window.jQuery) window.jQuery(document.body).trigger('added_to_cart', [res.fragments, res.cart_hash, window.jQuery(btn)]);
			PM.refreshCart(true).then(function () { PM.emit('pm:added', { button: btn, product: data.product_id }); });
		}).catch(function () {
			btn.removeAttribute('aria-busy');
			PM.toast(CFG.i18n ? CFG.i18n.error : 'Hata', 'error');
		});
	});
	document.addEventListener('pm:added', function () {
		if (!document.getElementById('pm-drawer-cart') || !PM.open('cart')) PM.toast(CFG.i18n ? CFG.i18n.added : 'Sepete eklendi');
	});

	/* Kaydırıcı */
	PM.c.rail = function (rail) {
		var track = rail.querySelector('.pm-rail__track');
		var prev = rail.querySelector('.pm-rail__prev'), next = rail.querySelector('.pm-rail__next');
		if (!track || !prev || !next) return;
		var upd = function () {
			prev.disabled = track.scrollLeft < 4;
			next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
		};
		prev.addEventListener('click', function () { track.scrollBy({ left: -track.clientWidth * .9, behavior: 'smooth' }); });
		next.addEventListener('click', function () { track.scrollBy({ left: track.clientWidth * .9, behavior: 'smooth' }); });
		track.addEventListener('scroll', upd, { passive: true });
		upd();
	};

	/* Yapışkan header: gözcü öğe görünmezse body'ye .pm-stuck */
	var initSticky = function () {
		var sentinel = document.querySelector('.pm-header-sentinel');
		if (!sentinel || !('IntersectionObserver' in window)) return;
		new IntersectionObserver(function (en) {
			document.body.classList.toggle('pm-stuck', !en[0].isIntersecting);
		}).observe(sentinel);
	};

	var boot = function () {
		PM.scan();
		initSticky();
		PM.refreshCart(false);
	};
	// Paketteki bileşen betikleri PM.c'ye kaydolduktan SONRA başlat.
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();
