/* Ürün detay sayfası etkileşimleri. Kullanıcı/ürün verisi DOM'a yalnız textContent ile yazılır. */
import { estimate, dayLabel, rangeLabel, leftLabel, transitClass, nearest, fold } from './delivery.js';
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};

	/* Oynatıcı öğesi (YouTube çerezsiz / sitenin video dosyası); yalnız oynatılacağı an kurulur. */
	var makePlayer = function (v, label) {
		var el;
		if (v.type === 'youtube') {
			el = document.createElement('iframe');
			el.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(v.id) + '?autoplay=1&rel=0&playsinline=1';
			el.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
			el.setAttribute('allowfullscreen', '');
			el.title = v.title || label;
		} else {
			el = document.createElement('video');
			el.src = v.url; el.controls = true; el.autoplay = true; el.playsInline = true; el.preload = 'metadata';
			if (v.title) el.setAttribute('aria-label', v.title);
		}
		el.className = 'pm-vbox__media';
		return el;
	};

	/* İzleme penceresi (.pm-vbox): oynatıcı yalnız açılınca kurulur, kapanınca silinir (ses/ağ durur). Görseldeki
	   "Videoyu İzle" ve açıklama altındaki galeri aynı işlevi kullanır. Döner: open(i, opener) ya da null. */
	var videoBox = function (vbox, vids, label) {
		if (!vbox || !vbox.showModal) return null;
		var screen = vbox.querySelector('.pm-vbox__screen');
		var picks = [].slice.call(vbox.querySelectorAll('.pm-vbox__pick'));
		var opener = null;
		var play = function (i) {
			var v = vids[i];
			if (!v) return;
			screen.textContent = '';
			screen.appendChild(makePlayer(v, label));
			picks.forEach(function (p, k) { p.setAttribute('aria-selected', k === i ? 'true' : 'false'); p.classList.toggle('is-active', k === i); });
		};
		picks.forEach(function (p) { p.addEventListener('click', function () { play(Number(p.getAttribute('data-i'))); }); });
		vbox.querySelector('.pm-vbox__x').addEventListener('click', function () { vbox.close(); });
		vbox.addEventListener('click', function (e) { if (e.target === vbox) vbox.close(); });
		vbox.addEventListener('close', function () { screen.textContent = ''; if (opener) opener.focus(); });
		return function (i, from) { if (!vids.length) return; opener = from || null; if (!vbox.open) vbox.showModal(); play(i); };
	};
	var parseVids = function (el) { try { return JSON.parse(el.getAttribute('data-pm-videos') || '[]'); } catch (e) { return []; } };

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
		// Video slaytı (yerleşim "slide"): kapağa tıklayınca galeride oynar; başka slayta geçince durur (kapak geri gelir).
		var gvids = parseVids(g);
		var stopVideos = function (except) {
			slides.forEach(function (s, k) {
				if (k !== except && s.__poster) { s.textContent = ''; s.appendChild(s.__poster); s.__poster = null; }
			});
		};
		var playSlide = function (s) {
			var v = gvids[Number(s.getAttribute('data-video'))];
			var btn = s.querySelector('.pm-gal__vplay');
			if (!v || !btn) return;
			s.__poster = btn;
			s.textContent = '';
			s.appendChild(makePlayer(v, btn.getAttribute('aria-label') || ''));
		};
		var mark = function (i) {
			if (i !== cur) stopVideos(i);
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
				var img = s.querySelector('.pm-gal__img');
				if (!img || s.hasAttribute('data-video')) return;
				s.addEventListener('mousemove', function (e) {
					var r = s.getBoundingClientRect();
					img.style.transformOrigin = ((e.clientX - r.left) / r.width * 100) + '% ' + ((e.clientY - r.top) / r.height * 100) + '%';
					s.classList.add('is-zoom');
				});
				s.addEventListener('mouseleave', function () { s.classList.remove('is-zoom'); });
			});
		}
		// Tam ekran yalnız görsellerde gezinir (video slaytları atlanır).
		var lbImg = lb && lb.querySelector('.pm-lightbox__img');
		var imgIdx = slides.map(function (s, k) { return s.hasAttribute('data-video') ? -1 : k; }).filter(function (k) { return k >= 0; });
		var showLb = function (i, dir) {
			if (!lb || !lb.showModal || !imgIdx.length) return;
			var n = slides.length, k = (i + n) % n, guard = 0;
			while (slides[k].hasAttribute('data-video') && guard++ < n) k = (k + (dir || 1) + n) % n;
			var s = slides[k], img = s.querySelector('.pm-gal__img') || s.querySelector('img');
			if (!img) return;
			cur = k;
			lbImg.src = s.getAttribute('data-full') || img.currentSrc;
			lbImg.alt = img.alt || '';
			if (!lb.open) lb.showModal();
		};
		slides.forEach(function (s) {
			s.addEventListener('click', function () {
				if (s.hasAttribute('data-video')) { if (s.querySelector('.pm-gal__vplay')) playSlide(s); return; }
				showLb(Number(s.getAttribute('data-i')));
			});
		});
		var zb = g.querySelector('.pm-gal__zoom');
		if (zb) zb.addEventListener('click', function () { showLb(cur); });
		if (lb) {
			lb.querySelector('.pm-lightbox__x').addEventListener('click', function () { lb.close(); });
			var lp = lb.querySelector('.pm-lightbox__prev'), ln = lb.querySelector('.pm-lightbox__next');
			if (lp) lp.addEventListener('click', function () { showLb(cur - 1, -1); });
			if (ln) ln.addEventListener('click', function () { showLb(cur + 1, 1); });
			lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
			lb.addEventListener('close', function () { go(cur, false); });
		}
		// "Videoyu İzle": oynatıcı yalnız tıklanınca kurulur (sayfa hızı değişmez); pencere kapanınca durur (öğe silinir).
		// Köşedeki "Videoyu İzle" ve küçük resimlerin sonundaki video kutusu aynı pencereyi açar.
		var openers = [].slice.call(g.querySelectorAll('[data-pm-vopen]'));
		var openVideo = openers.length && videoBox(g.querySelector('.pm-vbox'), gvids, (g.querySelector('.pm-gal__video') || openers[0]).textContent.trim());
		if (openVideo) openers.forEach(function (b) { b.addEventListener('click', function () { openVideo(Number(b.getAttribute('data-pm-vopen')) || 0, b); }); });
		// "Solda büyük küçük resimler": 4'ten fazla küçük resimde aşağı ok (sona gelince gizlenir).
		var more = g.querySelector('.pm-gal__more'), tlist = g.querySelector('.pm-gal__thumbs');
		if (more && tlist) {
			var upd = function () { more.hidden = tlist.scrollHeight - tlist.clientHeight - tlist.scrollTop < 4; };
			more.addEventListener('click', function () { tlist.scrollBy({ top: 124, behavior: 'smooth' }); });
			tlist.addEventListener('scroll', upd, { passive: true });
			window.addEventListener('resize', upd);
			upd();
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
			var more = PM.el('button', { type: 'button', class: 'pm-tabs__more' }, PM.t('pd_read_more'));
			more.addEventListener('click', function () { desc.classList.remove('is-clamped'); more.remove(); });
			desc.parentNode.insertBefore(more, desc.nextSibling); // video galerisinden önce
		}
	};

	/* Ürün videoları galerisi (açıklamanın altında): dosya videolarının karesi ve süresi galeri görününce yüklenir. */
	PM.c.vgallery = function (root) {
		var open = videoBox(root.querySelector('.pm-vbox'), parseVids(root), (root.querySelector('.pm-vgal__h') || root).textContent.trim());
		[].slice.call(root.querySelectorAll('.pm-vgal__item')).forEach(function (b) {
			if (open) b.addEventListener('click', function () { open(Number(b.getAttribute('data-i')), b); });
			var v = b.querySelector('video[data-src]');
			if (!v) return;
			var dur = b.querySelector('.pm-vgal__dur');
			v.addEventListener('loadedmetadata', function () {
				var s = Math.round(v.duration);
				if (!isFinite(s) || s <= 0 || !dur) return;
				dur.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
				dur.hidden = false;
			});
			v.preload = 'metadata';
			v.src = v.getAttribute('data-src');
			v.removeAttribute('data-src');
		});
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
			btn.textContent = n > 1 ? PM.t('pd_tog_add_n', { adet: n }) : PM.t('pd_tog_add_one');
		};
		boxes.forEach(function (b) { b.addEventListener('change', sum); });
		btn.addEventListener('click', function () {
			var ids = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-id'); });
			btn.setAttribute('aria-busy', 'true');
			var chain = Promise.resolve();
			ids.forEach(function (id) { chain = chain.then(function () { return PM.addItem(id, 1); }); });
			chain.then(function () { btn.removeAttribute('aria-busy'); PM.emit('pm:added', {}); })
				.catch(function (e) { btn.removeAttribute('aria-busy'); PM.toast(e && e.code ? PM.plain(e.message) : PM.cfg.i18n.error, 'error'); PM.refreshCart(true); });
		});
		sum();
	};

	/* Ürün formu: adet düğmeleri, sayfa yenilenmeden sepete ekleme, Hemen Al, yapışkan çubuk */
	var initForm = function () {
		var form = document.querySelector('.pm-pd form.cart');
		if (!form) return;
		PM.stepper(form);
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
				PM.setCart(d.cart);
				if (window.jQuery) window.jQuery(document.body).trigger('added_to_cart', [{}, d.cart.hash, window.jQuery(sub)]);
				PM.emit('pm:added', { product: fd.get('add-to-cart'), qty: Number(fd.get('quantity')) || 1 });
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
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = PM.t('stock_err_email'); return; }
		if (!consent) { msg.textContent = PM.t('stock_err_consent'); return; }
		var btn = f.querySelector('button');
		btn.setAttribute('aria-busy', 'true');
		fetch(f.getAttribute('data-pm-alert'), {
			method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ product: Number(f.querySelector('[name="product"]').value), email: email, consent: true, website: f.querySelector('[name="website"]').value })
		}).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); }).then(function (res) {
			btn.removeAttribute('aria-busy');
			msg.className = 'pm-alert__msg ' + (res.ok ? 'is-ok' : 'is-err');
			msg.textContent = res.ok ? (res.d.message || PM.t('stock_ok_short')) : (res.d.message || PM.cfg.i18n.error);
			if (res.ok) f.querySelector('.pm-alert__row').hidden = true;
		}).catch(function () { btn.removeAttribute('aria-busy'); msg.textContent = PM.cfg.i18n.error; });
	});

	/* Paylaş + kupon kopyala */
	PM.on('click', '[data-pm-share]', function (e, b) {
		var data = { title: b.getAttribute('data-title'), url: b.getAttribute('data-url') };
		if (navigator.share) { navigator.share(data).catch(function () { /* iptal */ }); return; }
		if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { PM.toast(PM.t('pd_share_copied')); });
	});
	PM.on('click', '[data-pm-copy]', function (e, b) {
		if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute('data-pm-copy')).then(function () { PM.toast(PM.t('pd_coupon_copied')); });
	});

	/* Kesim saati (Türkiye UTC+3, yaz saati yok) ve indirim bitiş sayacı */
	var pad = function (n) { return n < 10 ? '0' + n : String(n); };
	var fmtLeft = function (s) {
		var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
		return d ? PM.t('pd_time_left_days', { gun: d, saat: h, dakika: pad(m) }) : PM.t('pd_time_left', { saat: h, dakika: pad(m) });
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
		if (d.progress.state === 'free') { span.textContent = PM.t('pd_ship_cart_free'); el.classList.remove('is-progress'); }
		else { span.textContent = PM.t('pd_ship_cart_left', { kalan: d.progress.remaining_text }); el.classList.add('is-progress'); }
	});

	var boot = function () {
		initForm();
		tick();
		if (document.querySelector('[data-pm-cutoff], [data-pm-countdown]')) setInterval(tick, 30000);
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* Uyumlu ürünler kutusu: sekmeler + "Tümünü gör". Sepete ekleme base.js'deki Store API düğmesiyle. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c.relations = function (root) {
		root.addEventListener('click', function (e) {
			var tab = e.target.closest('[data-rel-tab]');
			if (tab) {
				var i = tab.getAttribute('data-rel-tab');
				root.querySelectorAll('[data-rel-tab]').forEach(function (b) { b.setAttribute('aria-selected', b === tab ? 'true' : 'false'); });
				root.querySelectorAll('[data-rel-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-rel-panel') !== i; });
				return;
			}
			var all = e.target.closest('[data-rel-all]');
			if (all) { all.closest('.pm-rel__panel').classList.add('is-all'); all.remove(); }
		});
	};
})();

/* Uzun kısa açıklama: CSS 5 satırda keser; taşıyorsa "Devamını oku" (kutunun içinde, kayma yok). */
(function () {
	'use strict';
	var run = function () {
		var d = document.querySelector('.pm-pd__summary .woocommerce-product-details__short-description');
		if (!d || d.scrollHeight <= d.clientHeight + 4) return;
		d.classList.add('has-more');
		var b = document.createElement('button');
		b.type = 'button';
		b.className = 'pm-pd__more';
		b.textContent = window.PM && PM.t ? PM.t('pd_read_more') : 'Devamını oku';
		b.addEventListener('click', function () { d.classList.add('is-open'); b.remove(); });
		d.appendChild(b);
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

/* Teslimat kutusu (inc/woo/delivery.php): sunucu ilk metni basar, burada güncel saatle yeniden hesaplanır (önbellekli
   sayfada da doğru). İl seçimi: liste (aranabilir) ya da "Konumumu kullan" — konum yalnız tarayıcıda en yakın il
   merkezine çevrilir, hiçbir yere gönderilmez. Seçim localStorage'da (pm_dbox_il). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	var KEY = 'pm_dbox_il';
	var readPick = function () { try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.p >= 1 && v.p <= 81 ? Number(v.p) : 0; } catch (e) { return 0; } };
	var savePick = function (p) { try { localStorage.setItem(KEY, JSON.stringify({ p: p })); } catch (e) { /* özel mod */ } };
	/* Şablon → düğümler; {değişken} değerleri <b> içinde (textContent). */
	var fill = function (el, tpl, vars) {
		el.textContent = '';
		String(tpl).split(/(\{[a-z_]+\})/).forEach(function (part) {
			var k = part.replace(/^\{|\}$/g, '');
			if (part === '{' + k + '}' && Object.prototype.hasOwnProperty.call(vars, k)) {
				var b = document.createElement('b'); b.textContent = vars[k]; el.appendChild(b);
			} else if (part) el.appendChild(document.createTextNode(part));
		});
	};
	PM.c.dbox = function (root) {
		var data = root.querySelector('.pm-dbox__d'), c;
		try { c = JSON.parse(data.textContent); } catch (e) { return; }
		var tx = c.tx, names = { today: tx.today, tomorrow: tx.tomorrow, days: tx.days, months: tx.months };
		var shipT = root.querySelector('.pm-dbox__ship .pm-dbox__t');
		var etaR = root.querySelector('.pm-dbox__eta'), etaT = etaR && etaR.querySelector('.pm-dbox__t');
		var addr = root.querySelector('.pm-dbox__addr'), addrT = addr && addr.querySelector('.pm-dbox__t');
		var panel = root.querySelector('.pm-dbox__p');
		var pick = readPick(), plate = pick || c.u || 0;
		var district = !pick || pick === c.u ? c.ud : '';

		var render = function () {
			var cls = plate && c.o ? transitClass(c.p, c.o, plate) : '';
			var est = estimate({ now: Date.now() / 1000, lead: c.lead, cut: c.cut, ship: c.ship, deliv: c.deliv, closed: c.closed, transit: cls ? c.t[cls] : null });
			if (!est) { root.hidden = true; return; }
			var gun = dayLabel(est.ship, est.today, names);
			if (est.left !== null && tx.cut) fill(shipT, tx.cut, { sure: leftLabel(est.left, tx.left, tx.left_min), gun: gun });
			else fill(shipT, tx.ship, { gun: gun });
			if (etaR) {
				var one = est.eta && est.eta[0] === est.eta[1], tpl = est.eta ? tx[one ? 'eta' : 'eta_range'] : '';
				etaR.hidden = !tpl;
				if (tpl) fill(etaT, tpl, { tarih: rangeLabel(est.eta[0], est.eta[1], names) });
			}
			if (addr) {
				var place = plate ? (district ? district + ', ' : '') + c.p[plate - 1][0] : '';
				if (plate && tx.addr) fill(addrT, tx.addr, { adres: place });
				else if (!plate && tx.addr_none) addrT.textContent = tx.addr_none;
				addr.hidden = plate ? !tx.addr : !tx.addr_none;
			}
		};

		var close = function (focus) {
			if (!panel || panel.hidden) return;
			panel.hidden = true; addr.setAttribute('aria-expanded', 'false');
			if (focus) addr.focus();
		};
		var choose = function (p) {
			plate = p; district = p === c.u ? c.ud : ''; savePick(p); render(); close(true);
		};
		var build = function () { // İl listesi DOM'a yalnız panel ilk açıldığında basılır.
			var mk = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
			var head = mk('div', 'pm-dbox__ph');
			head.appendChild(mk('b', '', tx.pick));
			var x = mk('button', 'pm-dbox__x'); x.type = 'button'; x.setAttribute('aria-label', tx.close); x.textContent = '×';
			x.addEventListener('click', function () { close(true); });
			head.appendChild(x);
			var q = mk('input', 'pm-dbox__q'); q.type = 'search'; q.placeholder = tx.search; q.setAttribute('aria-label', tx.search); q.autocomplete = 'off';
			var geo = mk('button', 'pm-dbox__geo', tx.geo); geo.type = 'button';
			var msg = mk('p', 'pm-dbox__msg'); msg.setAttribute('role', 'status'); msg.hidden = true;
			var ul = mk('ul', 'pm-dbox__l');
			var items = c.p.map(function (p, i) {
				var li = mk('li'), b = mk('button', '', p[0]); b.type = 'button'; b.setAttribute('data-il', String(i + 1));
				if (i + 1 === plate) b.setAttribute('aria-current', 'true');
				li.appendChild(b); ul.appendChild(li);
				return { li: li, key: fold(p[0]) };
			});
			q.addEventListener('input', function () {
				var v = fold(q.value.trim());
				items.forEach(function (it) { it.li.hidden = !!v && it.key.indexOf(v) !== 0 && it.key.indexOf(' ' + v) < 0; });
			});
			ul.addEventListener('click', function (e) { var b = e.target.closest('[data-il]'); if (b) choose(Number(b.getAttribute('data-il'))); });
			geo.addEventListener('click', function () {
				if (!navigator.geolocation) { msg.textContent = tx.geo_err; msg.hidden = !tx.geo_err; return; }
				msg.textContent = tx.geo_wait; msg.hidden = !tx.geo_wait; geo.disabled = true;
				navigator.geolocation.getCurrentPosition(function (pos) {
					geo.disabled = false; msg.hidden = true;
					var p = nearest(c.p, pos.coords.latitude, pos.coords.longitude);
					if (p) choose(p);
				}, function () {
					geo.disabled = false; msg.textContent = tx.geo_err; msg.hidden = !tx.geo_err;
				}, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
			});
			panel.appendChild(head);
			panel.appendChild(q);
			if (tx.geo) panel.appendChild(geo);
			panel.appendChild(msg);
			panel.appendChild(ul);
			panel.setAttribute('role', 'dialog');
			panel.setAttribute('aria-label', tx.pick);
		};
		if (addr && panel) {
			addr.addEventListener('click', function () {
				if (!panel.hidden) { close(false); return; }
				if (!panel.firstChild) build();
				panel.hidden = false; addr.setAttribute('aria-expanded', 'true');
				var q = panel.querySelector('.pm-dbox__q'); if (q) q.focus();
			});
			panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(true); });
			document.addEventListener('click', function (e) { if (!panel.hidden && !root.contains(e.target)) close(false); });
		}
		render();
		setInterval(render, 30000);
	};
})();
