/* Ürün detay sayfası etkileşimleri. Kullanıcı/ürün verisi DOM'a yalnız textContent ile yazılır. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};

	/* Galeri: kaydırma, küçük resim, masaüstü yakınlaştırma, tam ekran */
	PM.c.gallery = function (g) {
		var track = g.querySelector('.pm-gal__track');
		var slides = [].slice.call(g.querySelectorAll('.pm-gal__slide'));
		var thumbs = [].slice.call(g.querySelectorAll('.pm-gal__thumb'));
		var count = g.querySelector('.pm-gal__count b');
		var lb = g.querySelector('.pm-lightbox');
		var cur = 0;
		var go = function (i, smooth) {
			if (!slides.length) return;
			cur = (i + slides.length) % slides.length;
			track.scrollTo({ left: slides[cur].offsetLeft, behavior: smooth === false ? 'auto' : 'smooth' });
		};
		var mark = function (i) {
			cur = i;
			thumbs.forEach(function (t, k) { t.classList.toggle('is-active', k === i); t.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
			if (count) count.textContent = String(i + 1);
		};
		if ('IntersectionObserver' in window) {
			var io = new IntersectionObserver(function (en) {
				en.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio > .6) mark(Number(e.target.getAttribute('data-i'))); });
			}, { root: track, threshold: [.6] });
			slides.forEach(function (s) { io.observe(s); });
		}
		thumbs.forEach(function (t) { t.addEventListener('click', function () { go(Number(t.getAttribute('data-i'))); }); });
		var prev = g.querySelector('.pm-gal__prev'), next = g.querySelector('.pm-gal__next');
		if (prev) prev.addEventListener('click', function () { go(cur - 1); });
		if (next) next.addEventListener('click', function () { go(cur + 1); });
		track.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') go(cur - 1); if (e.key === 'ArrowRight') go(cur + 1); });
		if (window.matchMedia('(hover: hover) and (min-width: 1024px)').matches) {
			slides.forEach(function (s) {
				var img = s.querySelector('img');
				s.addEventListener('mousemove', function (e) {
					var r = s.getBoundingClientRect();
					img.style.transformOrigin = ((e.clientX - r.left) / r.width * 100) + '% ' + ((e.clientY - r.top) / r.height * 100) + '%';
					s.classList.add('is-zoom');
				});
				s.addEventListener('mouseleave', function () { s.classList.remove('is-zoom'); });
			});
		}
		var lbImg = lb && lb.querySelector('.pm-lightbox__img');
		var showLb = function (i) {
			if (!lb || !lb.showModal || !slides.length) return;
			cur = (i + slides.length) % slides.length;
			var s = slides[cur];
			lbImg.src = s.getAttribute('data-full') || s.querySelector('img').currentSrc;
			lbImg.alt = s.querySelector('img').alt || '';
			if (!lb.open) lb.showModal();
		};
		slides.forEach(function (s) { s.addEventListener('click', function () { showLb(Number(s.getAttribute('data-i'))); }); });
		var zb = g.querySelector('.pm-gal__zoom');
		if (zb) zb.addEventListener('click', function () { showLb(cur); });
		if (lb) {
			lb.querySelector('.pm-lightbox__x').addEventListener('click', function () { lb.close(); });
			var lp = lb.querySelector('.pm-lightbox__prev'), ln = lb.querySelector('.pm-lightbox__next');
			if (lp) lp.addEventListener('click', function () { showLb(cur - 1); });
			if (ln) ln.addEventListener('click', function () { showLb(cur + 1); });
			lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
			lb.addEventListener('close', function () { go(cur, false); });
		}
		// Varyasyon seçilince Woo'nun görseli: ilk slaytı değiştir.
		if (window.jQuery) {
			window.jQuery('form.variations_form').on('found_variation', function (e, v) {
				if (v && v.image && v.image.src && slides[0]) {
					var im = slides[0].querySelector('img');
					im.src = v.image.src; im.removeAttribute('srcset');
					slides[0].setAttribute('data-full', v.image.full_src || v.image.src);
					go(0);
				}
			});
		}
	};

	/* Sekmeler (masaüstü) / akordeon (mobil) + uzun açıklamayı katla */
	PM.c.tabs = function (root) {
		var mq = window.matchMedia('(min-width: 1024px)');
		var btns = [].slice.call(root.querySelectorAll('.pm-tabs__nav button'));
		var panels = [].slice.call(root.querySelectorAll('.pm-tabs__panel'));
		var select = function (key) {
			btns.forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === key ? 'true' : 'false'); });
			panels.forEach(function (p) {
				var on = p.id === 'pm-tab-' + key;
				if (mq.matches) { p.open = on; p.hidden = !on; } else if (on) { p.open = true; }
			});
		};
		var apply = function () {
			root.classList.toggle('is-tabs', mq.matches);
			if (mq.matches) {
				var on = btns.filter(function (b) { return b.getAttribute('aria-selected') === 'true'; })[0] || btns[0];
				if (on) select(on.getAttribute('data-tab'));
			} else { panels.forEach(function (p) { p.hidden = false; }); }
		};
		btns.forEach(function (b) { b.addEventListener('click', function () { select(b.getAttribute('data-tab')); }); });
		mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply);
		apply();
		document.addEventListener('click', function (e) {
			var a = e.target.closest('[data-pm-tab-open]');
			if (!a) return;
			e.preventDefault();
			select(a.getAttribute('data-pm-tab-open'));
			root.scrollIntoView({ behavior: 'smooth', block: 'start' });
		});
		var desc = root.querySelector('#pm-tab-description .pm-tabs__body');
		if (desc && desc.scrollHeight > 520) {
			desc.classList.add('is-clamped');
			var more = PM.el('button', { type: 'button', class: 'pm-tabs__more' }, 'Devamını oku');
			more.addEventListener('click', function () { desc.classList.remove('is-clamped'); more.remove(); });
			desc.parentNode.appendChild(more);
		}
	};

	/* Sıkça birlikte alınanlar: toplam + tek tıkla ekleme (Woo'nun standart add_to_cart ucu) */
	PM.c.together = function (root) {
		var boxes = [].slice.call(root.querySelectorAll('input[type="checkbox"]'));
		var total = root.querySelector('.pm-tog__total');
		var btn = root.querySelector('.pm-tog__add');
		var fmt = function (v) { return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (total.getAttribute('data-cur') || ''); };
		var sum = function () {
			var t = 0, n = 0;
			boxes.forEach(function (b) { if (b.checked) { t += Number(b.getAttribute('data-price')) || 0; n++; } });
			total.textContent = fmt(t);
			btn.textContent = n > 1 ? n + ' ürünü sepete ekle' : 'Sepete ekle';
		};
		boxes.forEach(function (b) { b.addEventListener('change', sum); });
		btn.addEventListener('click', function () {
			var ids = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-id'); });
			btn.setAttribute('aria-busy', 'true');
			var chain = Promise.resolve();
			ids.forEach(function (id) { chain = chain.then(function () { return PM.post(PM.wcAjax('add_to_cart'), { product_id: id, quantity: 1 }); }); });
			chain.then(function () { return PM.refreshCart(true); }).then(function () { btn.removeAttribute('aria-busy'); PM.emit('pm:added', {}); })
				.catch(function () { btn.removeAttribute('aria-busy'); PM.toast(PM.cfg.i18n.error, 'error'); });
		});
		sum();
	};

	/* Son gezilenler */
	var RV = 'pm_recent';
	PM.c.recent = function (sec) {
		var curId = Number(sec.getAttribute('data-current'));
		var ids = [];
		try { ids = JSON.parse(localStorage.getItem(RV) || '[]'); } catch (e) { ids = []; }
		var show = ids.filter(function (i) { return i !== curId; }).slice(0, 10);
		try { localStorage.setItem(RV, JSON.stringify([curId].concat(ids.filter(function (i) { return i !== curId; })).slice(0, 20))); } catch (e) { /* yok */ }
		if (!show.length) return;
		fetch(PM.withParam(sec.getAttribute('data-url'), 'ids', show.join(',')) + '&list=recent', { credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (d) {
				if (!d || !d.html) return;
				// Sunucu, kendi kaçışlı kart şablonlarımızdan HTML üretir (bkz. inc/rest.php).
				var doc = new DOMParser().parseFromString('<ul>' + d.html + '</ul>', 'text/html');
				var track = sec.querySelector('.pm-rail__track');
				[].slice.call(doc.body.firstChild.children).forEach(function (li) { track.appendChild(document.importNode(li, true)); });
				sec.hidden = false;
				PM.scan(sec);
				PM.emit('pm:region', { root: sec });
			}).catch(function () { /* sessiz */ });
	};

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

	/* Ürün formu: adet düğmeleri, sayfa yenilenmeden sepete ekleme, Hemen Al, yapışkan çubuk */
	var initForm = function () {
		var form = document.querySelector('.pm-pd form.cart');
		if (!form) return;
		form.querySelectorAll('.quantity').forEach(function (q) {
			var input = q.querySelector('.qty');
			if (!input || input.type === 'hidden' || q.querySelector('.pm-qbtn')) return;
			var mk = function (icon, label, dir) {
				var b = PM.el('button', { type: 'button', class: 'pm-qbtn', 'aria-label': label });
				b.appendChild(PM.icon(icon));
				b.addEventListener('click', function () {
					var step = Number(input.step) || 1, min = input.min !== '' ? Number(input.min) : 1, max = input.max !== '' ? Number(input.max) : Infinity;
					var v = (Number(input.value) || min) + dir * step;
					input.value = String(Math.min(max, Math.max(min, v)));
					input.dispatchEvent(new Event('change', { bubbles: true }));
				});
				return b;
			};
			q.insertBefore(mk('minus', 'Azalt', -1), input);
			q.appendChild(mk('plus', 'Artır', 1));
		});
		form.addEventListener('submit', function (e) {
			var sub = e.submitter || form.querySelector('.single_add_to_cart_button');
			if (!window.fetch || !window.FormData || form.classList.contains('pm-no-ajax')) return;
			if (sub && sub.classList.contains('disabled')) return; // Woo varyasyon uyarısı kendi işler
			e.preventDefault();
			var fd = new FormData(form);
			if (sub && sub.name && !fd.has(sub.name)) fd.append(sub.name, sub.value);
			if (!fd.has('add-to-cart')) { var b = form.querySelector('[name="add-to-cart"]'); if (b) fd.append('add-to-cart', b.value); }
			var btns = form.querySelectorAll('button[type="submit"]');
			btns.forEach(function (b) { b.setAttribute('aria-busy', 'true'); });
			PM.post(PM.wcAjax('pm_add_to_cart'), fd).then(function (d) {
				btns.forEach(function (b) { b.removeAttribute('aria-busy'); });
				if (!d.ok) { PM.toast((d.errors && d.errors[0]) || PM.cfg.i18n.error, 'error'); return; }
				if (d.checkout) { location.href = d.checkout; return; }
				PM.cart = { count: d.cart.count, data: d.cart };
				PM.setCounts('cart', d.cart.count);
				try { if (d.cart.hash) sessionStorage.setItem('pm_cart_' + d.cart.hash, JSON.stringify(d.cart)); } catch (err) { /* yok */ }
				PM.emit('pm:cart', PM.cart);
				if (window.jQuery) window.jQuery(document.body).trigger('added_to_cart', [{}, d.cart.hash, window.jQuery(sub)]);
				PM.emit('pm:added', { product: fd.get('add-to-cart') });
			}).catch(function () {
				btns.forEach(function (b) { b.removeAttribute('aria-busy'); });
				form.classList.add('pm-no-ajax');
				if (sub) sub.click(); else form.submit();
			});
		});
		var bar = document.querySelector('[data-pm-sbar]');
		var main = form.querySelector('.single_add_to_cart_button');
		if (bar && main && 'IntersectionObserver' in window) {
			bar.hidden = false;
			new IntersectionObserver(function (en) {
				var below = !en[0].isIntersecting && en[0].boundingClientRect.top < 0;
				bar.classList.toggle('is-on', below);
			}).observe(main);
			bar.querySelector('[data-pm-sbar-buy]').addEventListener('click', function () {
				if (main.classList.contains('disabled') || form.classList.contains('variations_form')) {
					form.scrollIntoView({ behavior: 'smooth', block: 'center' });
					if (!main.classList.contains('disabled')) main.click();
					return;
				}
				main.click();
			});
		}
	};

	/* Stok uyarısı formu */
	PM.on('submit', '[data-pm-alert]', function (e, f) {
		e.preventDefault();
		var msg = f.querySelector('.pm-alert__msg');
		var email = f.querySelector('[name="email"]').value.trim();
		var consent = f.querySelector('[name="consent"]').checked;
		msg.className = 'pm-alert__msg is-err';
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Geçerli bir e-posta adresi girin.'; return; }
		if (!consent) { msg.textContent = 'Bildirim için onay kutusunu işaretleyin.'; return; }
		var btn = f.querySelector('button');
		btn.setAttribute('aria-busy', 'true');
		fetch(f.getAttribute('data-pm-alert'), {
			method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ product: Number(f.querySelector('[name="product"]').value), email: email, consent: true, website: f.querySelector('[name="website"]').value })
		}).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); }).then(function (res) {
			btn.removeAttribute('aria-busy');
			msg.className = 'pm-alert__msg ' + (res.ok ? 'is-ok' : 'is-err');
			msg.textContent = res.ok ? (res.d.message || 'Kaydınız alındı.') : (res.d.message || PM.cfg.i18n.error);
			if (res.ok) f.querySelector('.pm-alert__row').hidden = true;
		}).catch(function () { btn.removeAttribute('aria-busy'); msg.textContent = PM.cfg.i18n.error; });
	});

	/* Paylaş + kupon kopyala */
	PM.on('click', '[data-pm-share]', function (e, b) {
		var data = { title: b.getAttribute('data-title'), url: b.getAttribute('data-url') };
		if (navigator.share) { navigator.share(data).catch(function () { /* iptal */ }); return; }
		if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { PM.toast('Bağlantı kopyalandı'); });
	});
	PM.on('click', '[data-pm-copy]', function (e, b) {
		if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute('data-pm-copy')).then(function () { PM.toast('Kupon kodu kopyalandı'); });
	});

	/* Kesim saati (Türkiye UTC+3, yaz saati yok) ve indirim bitiş sayacı */
	var pad = function (n) { return n < 10 ? '0' + n : String(n); };
	var fmtLeft = function (s) {
		var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
		return (d ? d + ' gün ' : '') + h + ' sa ' + pad(m) + ' dk';
	};
	var tick = function () {
		var now = Date.now();
		document.querySelectorAll('[data-pm-cutoff]').forEach(function (el) {
			var p = el.getAttribute('data-pm-cutoff').split(':');
			var tr = new Date(now + 3 * 3600000);
			var day = tr.getUTCDay();
			var cut = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate(), Number(p[0]), Number(p[1])) - 3 * 3600000;
			var left = Math.floor((cut - now) / 1000);
			var ok = day >= 1 && day <= 5 && left > 0;
			el.hidden = !ok;
			if (ok) el.querySelector('b').textContent = fmtLeft(left);
		});
		document.querySelectorAll('[data-pm-countdown]').forEach(function (el) {
			var left = Number(el.getAttribute('data-pm-countdown')) - Math.floor(now / 1000);
			if (left <= 0) { el.hidden = true; return; }
			el.querySelector('b').textContent = fmtLeft(left);
		});
	};

	/* Ürün sayfası ücretsiz kargo: sepete göre kalan tutar */
	document.addEventListener('pm:cart', function (e) {
		var el = document.querySelector('[data-pm-ship]');
		var d = e.detail && e.detail.data;
		if (!el || el.getAttribute('data-pm-ship') === 'free' || !d || !d.count || !d.progress) return;
		var span = el.querySelector('span');
		if (d.progress.state === 'free') { span.textContent = 'Sepetinizle kargo bedava'; el.classList.remove('is-progress'); }
		else { span.textContent = 'Sepetinizle ücretsiz kargoya ' + d.progress.remaining_text + ' kaldı'; el.classList.add('is-progress'); }
	});

	var boot = function () {
		initForm();
		tick();
		if (document.querySelector('[data-pm-cutoff], [data-pm-countdown]')) setInterval(tick, 30000);
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
