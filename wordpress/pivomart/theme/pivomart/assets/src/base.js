/* Pivomart temel JS: olay delegasyonu, çekmeceler, bileşen başlatıcı, toast, sepet durumu, AJAX yardımcıları.
   jQuery'ye bağımlı değildir. Kullanıcı/ürün verisi DOM'a yalnız textContent ile yazılır. */
(function () {
	'use strict';
	var CFG = window.PMCFG || {};
	var PM = (window.PM = window.PM || {});
	PM.c = PM.c || {};
	PM.cfg = CFG;
	/* Panelden değiştirilebilen metin (Pivomart → Metinler): PM.t('anahtar', {degisken: 'değer'}). Boşsa '' (gizli). */
	PM.t = function (k, vars) {
		var s = (CFG.t || {})[k];
		if (s == null) return '';
		if (vars) Object.keys(vars).forEach(function (v) { s = s.split('{' + v + '}').join(String(vars[v])); });
		return s;
	};
	/* Metin kaydı yoksa (eski önbellekli sayfa) eski metin; yönetici boşalttıysa ''. */
	var tx = function (k, fb) { return CFG.t && Object.prototype.hasOwnProperty.call(CFG.t, k) ? PM.t(k) : fb; };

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

	/* WooCommerce Store API (wc/store/v1). Değişiklik istekleri 'Nonce' başlığı ister; değer her yanıtta yenilenir.
	   Nonce yoksa ya da süresi geçmişse önce sepet okunur, istek bir kez tekrarlanır. */
	var storeNonce = '';
	var storeReq = function (path, method, body) {
		var h = { 'Content-Type': 'application/json' };
		if (storeNonce) h.Nonce = storeNonce;
		return fetch((CFG.store || '/wp-json/wc/store/v1/') + path, { method: method || 'GET', credentials: 'same-origin', headers: h, body: body ? JSON.stringify(body) : undefined })
			.then(function (r) {
				var n = r.headers.get('Nonce');
				if (n) storeNonce = n;
				return r.json().catch(function () { return {}; }).then(function (j) {
					if (!r.ok) { var e = new Error(j && j.message ? j.message : String(r.status)); e.code = j && j.code; throw e; }
					return j;
				});
			});
	};
	PM.store = function (path, method, body) {
		if (!method || method === 'GET') return storeReq(path);
		var run = function () { return storeReq(path, method, body); };
		return (storeNonce ? Promise.resolve() : storeReq('cart')).then(run).catch(function (e) {
			if (e.code !== 'woocommerce_rest_missing_nonce' && e.code !== 'woocommerce_rest_invalid_nonce') throw e;
			return storeReq('cart').then(run);
		});
	};
	/* Store API hata metni HTML içerebilir → yalnız düz metin. */
	PM.plain = function (s) { return new DOMParser().parseFromString(String(s || ''), 'text/html').body.textContent || ''; };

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

	/* Onaylı işlem: [data-pm-confirm="soru"] önce sorar. Gönder düğmesi onaylanınca normal gönderir; diğerleri
	   öğede 'pm:confirmed' olayı yayar (bileşen dinler). */
	PM.on('click', '[data-pm-confirm]', function (e, el) {
		var m = el.getAttribute('data-pm-confirm');
		if (m && !window.confirm(m)) { e.preventDefault(); return; }
		if (!(el.tagName === 'BUTTON' && el.type === 'submit')) el.dispatchEvent(new CustomEvent('pm:confirmed'));
	});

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
		return PM.store('cart').then(PM.setCart).catch(function () { return PM.cart; });
	};
	/* Store API sepet yanıtı (ya da doğrudan tema verisi) → durum + olay. */
	PM.setCart = function (res) {
		var d = res && res.extensions ? res.extensions.pivomart : res;
		if (!d) return PM.cart;
		// Store API adet kuralları (en az, en çok, katları — ör. 12'li paket) satırlara eklenir.
		if (res && res.items && d.items) {
			var lim = {};
			res.items.forEach(function (i) { lim[i.key] = i.quantity_limits; });
			d.items.forEach(function (i) { if (lim[i.key]) i.lim = lim[i.key]; });
		}
		PM.cart = { count: d.count || 0, data: d };
		setCounts('cart', PM.cart.count);
		try { if (d.hash) sessionStorage.setItem('pm_cart_' + d.hash, JSON.stringify(d)); } catch (e) { /* yok say */ }
		PM.emit('pm:cart', PM.cart);
		return PM.cart;
	};

	/* Liste sayfalarında basit ürün için sayfa yenilenmeden sepete ekleme: WooCommerce Store API (cart/add-item).
	   Woo'nun eklenme doğrulamaları (stok, PivoXML en az adet) API içinde aynen çalışır. */
	PM.addItem = function (id, qty) {
		return PM.store('cart/add-item', 'POST', { id: Number(id), quantity: Number(qty) || 1 }).then(PM.setCart);
	};
	PM.on('click', '.add_to_cart_button.ajax_add_to_cart', function (e, btn) {
		var id = btn.getAttribute('data-product_id');
		if (!id) return;
		e.preventDefault();
		btn.setAttribute('aria-busy', 'true');
		PM.addItem(id, btn.getAttribute('data-quantity')).then(function () {
			btn.removeAttribute('aria-busy');
			btn.classList.add('added');
			// GTM4WP vb. ölçüm eklentileri Woo'nun jQuery olayını dinler.
			if (window.jQuery) window.jQuery(document.body).trigger('added_to_cart', [{}, PM.cookie('woocommerce_cart_hash'), window.jQuery(btn)]);
			PM.emit('pm:added', { button: btn, product: id, qty: Number(btn.getAttribute('data-quantity')) || 1 });
		}).catch(function (err) {
			btn.removeAttribute('aria-busy');
			var url = btn.getAttribute('href');
			// Seçenek isteyen ürün vb.: ürün sayfasına git; diğer hatalarda Woo'nun mesajını göster.
			if (url && url.indexOf('add-to-cart=') === -1 && url !== '#') { location.href = url; return; }
			var em = err && err.message && err.code ? PM.plain(err.message) : tx('js_error', CFG.i18n ? CFG.i18n.error : 'Hata');
			if (em) PM.toast(em, 'error');
		});
	});
	// Ölçüm: sepete ekleme (GA4 add_to_cart) — en son eklenen ürün sepette en üstte (bkz. inc/woo/cart.php).
	document.addEventListener('pm:added', function (e) {
		var it = PM.cart && PM.cart.data && PM.cart.data.items && PM.cart.data.items[0];
		if (!window.gtag || !it || !it.ga) return;
		var q = Number(e.detail && e.detail.qty) || 1;
		var item = Object.assign({}, it.ga, { quantity: q });
		window.gtag('event', 'add_to_cart', { currency: (window.PMGT && PMGT.currency) || 'TRY', value: Math.round(item.price * q * 100) / 100, items: [item] });
	});
	document.addEventListener('pm:added', function () {
		if (document.getElementById('pm-drawer-cart') && PM.open('cart')) return;
		var m = tx('js_added', CFG.i18n ? CFG.i18n.added : 'Sepete eklendi');
		if (m) PM.toast(m);
	});

	/* Önbellekli sayfadaki Woo form nonce'larını tazele (wc-ajax=pm_nonces; izin listesindeki alanlar). */
	PM.freshNonces = function (root) {
		var inputs = (root || document).querySelectorAll('input[type="hidden"][name$="-nonce"]');
		if (!inputs.length) return;
		fetch(PM.wcAjax('pm_nonces'), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
			inputs.forEach(function (i) { if (d[i.name]) i.value = d[i.name]; });
		}).catch(function () { /* sayfadaki değer kalır */ });
	};

	/* Adet kutusu: −/+ düğmeleri (Woo .quantity işaretlemesi üzerine; değişiklik 'change' olayıyla bildirilir). */
	PM.stepper = function (root) {
		(root || document).querySelectorAll('.quantity').forEach(function (q) {
			var input = q.querySelector('.qty');
			if (!input || input.type === 'hidden' || q.querySelector('.pm-qbtn')) return;
			var mk = function (icon, label, dir) {
				var b = PM.el('button', { type: 'button', class: 'pm-qbtn', 'aria-label': label });
				b.appendChild(PM.icon(icon));
				b.addEventListener('click', function () {
					var step = Number(input.step) || 1, min = input.min !== '' ? Number(input.min) : 1, max = input.max !== '' && Number(input.max) > 0 ? Number(input.max) : Infinity;
					var v = (Number(input.value) || min) + dir * step;
					input.value = String(Math.min(max, Math.max(min, v)));
					input.dispatchEvent(new Event('change', { bubbles: true }));
				});
				return b;
			};
			q.classList.add('pm-qty');
			q.insertBefore(mk('minus', tx('js_qty_minus', 'Azalt'), -1), input);
			q.appendChild(mk('plus', tx('js_qty_plus', 'Artır'), 1));
		});
	};

	/* Sunucuda basılmış −/+ düğmeleri (data-dir): sayfa açılır açılmaz çalışır, bileşen başlatmayı beklemez. */
	PM.on('click', '.pm-qbtn[data-dir]', function (e, b) {
		var input = b.parentNode.querySelector('.qty');
		if (!input) return;
		var step = Number(input.step) || 1, min = input.min !== '' ? Number(input.min) : 1, max = input.max !== '' && Number(input.max) > 0 ? Number(input.max) : Infinity;
		input.value = String(Math.min(max, Math.max(min, (Number(input.value) || min) + Number(b.getAttribute('data-dir')) * step)));
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});

	/* Footer bağlantı sütunları: telefonda aç/kapat. */
	PM.on('click', '.pm-fl__t', function (e, b) {
		var box = b.closest('.pm-fl');
		b.setAttribute('aria-expanded', box.classList.toggle('is-open') ? 'true' : 'false');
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

	/* Sayfa içi bağlantılar (#bölüm): hedef yapışkan header'ın altında kalmasın (başlığı görünsün), yumuşak kaysın. */
	var initAnchors = function () {
		document.addEventListener('click', function (e) {
			var a = e.target.closest && e.target.closest('a[href^="#"]');
			if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
			if (a.matches('.woocommerce-review-link, [data-pm-tab-open], [role="tab"]')) return; // Kendi işleyicileri var.
			var id = a.getAttribute('href').slice(1);
			var t = id && document.getElementById(id);
			if (!t) return;
			var wide = window.innerWidth >= 1024;
			var hdr = document.querySelector(wide ? '.pm-hdr.is-sticky' : '.pm-mhdr');
			var off = 12;
			if (hdr) {
				var bar = wide && hdr.querySelector('.pm-hdr__top'); // Üst şerit kayınca gizlenir.
				off += hdr.offsetHeight - (bar ? bar.offsetHeight : 0);
			}
			if (document.body.classList.contains('admin-bar') && window.innerWidth > 600) off += window.innerWidth > 782 ? 32 : 46;
			e.preventDefault();
			var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			window.scrollTo({ top: t.getBoundingClientRect().top + window.pageYOffset - off, behavior: calm ? 'auto' : 'smooth' });
			if (history.replaceState) history.replaceState(null, '', '#' + id);
		});
	};

	var boot = function () {
		PM.scan();
		initSticky();
		initAnchors();
		// Sunucudan tek seferlik bildirim (ör. Google ile giriş/üyelik sonrası): çerez okunur, silinir, toast gösterilir.
		var fl = PM.cookie('pm_flash');
		if (fl) {
			document.cookie = 'pm_flash=; Max-Age=0; path=/';
			var msg = { g_new: PM.t('acc_google_welcome_new'), g_in: PM.t('acc_google_welcome') }[fl];
			if (msg) PM.toast(msg);
		}
		PM.refreshCart(false);
	};
	// Paketteki bileşen betikleri PM.c'ye kaydolduktan SONRA başlat.
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();

/* Favoriler (tarayıcıda, localStorage): kalp düğmeleri, sayaç, pm:wish olayı — her sayfada (çekmece + kartlar). */
(function () {
	'use strict';
	var KEY = 'pm_wish';
	var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
	var write = function (ids) { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) { /* özel mod */ } };
	var sync = function (root) {
		var ids = read();
		(root || document).querySelectorAll('[data-pm-wish]').forEach(function (b) {
			b.setAttribute('aria-pressed', ids.indexOf(Number(b.getAttribute('data-pm-wish'))) > -1 ? 'true' : 'false');
		});
		if (window.PM && PM.setCounts) PM.setCounts('wishlist', ids.length);
	};
	window.PM = window.PM || {};
	PM.wish = {
		read: read,
		sync: sync,
		remove: function (id) {
			write(read().filter(function (x) { return x !== Number(id); }));
			sync();
			if (PM.emit) PM.emit('pm:wish', { id: Number(id), added: false });
		}
	};
	PM.c = PM.c || {};
	document.addEventListener('click', function (e) {
		var b = e.target.closest && e.target.closest('[data-pm-wish]');
		if (!b) return;
		e.preventDefault();
		var id = Number(b.getAttribute('data-pm-wish'));
		var ids = read();
		var i = ids.indexOf(id);
		if (i > -1) ids.splice(i, 1); else ids.unshift(id);
		write(ids.slice(0, 200));
		sync();
		var wt = i > -1 ? ['js_wish_removed', 'Favorilerden çıkarıldı'] : ['js_wish_added', 'Favorilere eklendi'];
		var wcfg = (window.PMCFG || {}).t;
		var wm = wcfg && Object.prototype.hasOwnProperty.call(wcfg, wt[0]) ? PM.t(wt[0]) : wt[1];
		if (PM.toast && wm) PM.toast(wm);
		if (PM.emit) PM.emit('pm:wish', { id: id, added: i < 0 });
		// Sepetteki "N kişi favorilerine ekledi" için isimsiz sayaç (yalnız özellik açıkken; ziyaretçi başına bir kez sayılır).
		var pw = (window.PMCFG || {}).popWish;
		if (i < 0 && pw) fetch(pw, { method: 'POST', credentials: 'omit', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) }).catch(function () {});
	});
	document.addEventListener('pm:region', function (e) { sync(e.detail && e.detail.root); });
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { sync(); }); else sync();
})();


