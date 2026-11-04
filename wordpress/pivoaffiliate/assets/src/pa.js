/* PivoAffiliate — tek betik (defer, jQuery yok). Kullanıcı verisi DOM'a yalnız öznitelik/textContent ile yazılır. */
(() => {
	const d = document;
	const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

	// Ortaklık tıklaması → PivoXML sayacı (imzalı adres; arka planda, sayfadan çıkışı bekletmez, kişisel veri yok).
	d.addEventListener('click', (ev) => {
		const a = ev.target instanceof Element ? ev.target.closest('a[data-pa-click]') : null;
		if (!a) return;
		const url = a.getAttribute('data-pa-click');
		if (!url || !/^https:\/\//i.test(url)) return;
		try {
			if (!(navigator.sendBeacon && navigator.sendBeacon(url))) fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true });
		} catch (e) { /* sayaç ulaşılamazsa yönlendirme yine olur */ }
	}, true);

	// Aç/kapa düğmeleri (mobil menü, arama): data-pa-toggle="<hedef id>".
	const toggles = d.querySelectorAll('[data-pa-toggle]');
	const close = (btn) => {
		const t = d.getElementById(btn.getAttribute('data-pa-toggle'));
		if (t) t.classList.remove('is-open');
		btn.setAttribute('aria-expanded', 'false');
		d.documentElement.classList.toggle('pa-lock', !!d.querySelector('.pa-drawer.is-open'));
	};
	toggles.forEach((btn) => {
		btn.addEventListener('click', () => {
			const t = d.getElementById(btn.getAttribute('data-pa-toggle'));
			if (!t) return;
			const open = !t.classList.contains('is-open');
			toggles.forEach((o) => { if (o !== btn) close(o); });
			t.classList.toggle('is-open', open);
			btn.setAttribute('aria-expanded', String(open));
			d.documentElement.classList.toggle('pa-lock', !!d.querySelector('.pa-drawer.is-open'));
			if (open) {
				const f = t.querySelector('input[type="search"], a');
				if (f) f.focus();
			}
		});
	});
	d.addEventListener('keydown', (ev) => {
		if (ev.key !== 'Escape') return;
		toggles.forEach((btn) => {
			if (btn.getAttribute('aria-expanded') === 'true') { close(btn); btn.focus(); }
		});
	});

	// "Tüm Kategoriler" (masaüstü): fareyle CSS açar; tıklama/dokunma ve klavye için is-open.
	d.querySelectorAll('[data-pa-allcats]').forEach((box) => {
		const btn = box.querySelector('.pa-allcats__btn');
		if (!btn) return;
		const set = (open) => { box.classList.toggle('is-open', open); btn.setAttribute('aria-expanded', String(open)); };
		btn.addEventListener('click', () => set(!box.classList.contains('is-open')));
		d.addEventListener('click', (ev) => { if (ev.target instanceof Node && !box.contains(ev.target)) set(false); });
		box.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { set(false); btn.focus(); } });
	});

	// Sekmeler (ana sayfa sekmeli liste): [data-pa-tabs] içinde role=tab düğmeleri → aynı kimlikli paneller.
	d.querySelectorAll('[data-pa-tabs]').forEach((box) => {
		const tabs = Array.from(box.querySelectorAll('[role="tab"]'));
		const show = (t) => {
			tabs.forEach((x) => {
				const on = x === t;
				x.setAttribute('aria-selected', String(on));
				x.tabIndex = on ? 0 : -1;
				const p = d.getElementById(x.getAttribute('aria-controls') || '');
				if (p) p.hidden = !on;
			});
		};
		tabs.forEach((t, i) => {
			t.addEventListener('click', () => show(t));
			t.addEventListener('keydown', (ev) => {
				const k = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
				if (!k) return;
				const n = tabs[(i + k + tabs.length) % tabs.length];
				show(n); n.focus();
			});
		});
	});

	// Kaydırmalı vitrin (hero): önceki/sonraki + noktalar; görünümde birden çok kart olabilir (masaüstünde 2). Sona gelince başa
	// döner. Otomatik kaydırma (data-pa-auto="1", hareket azaltılmadıysa) YALNIZ vitrin ekrandayken ve sekme görünürken çalışır;
	// kaydırma olayı karede bir işlenir, nokta öznitelikleri yalnız değişince yazılır (gereksiz stil hesaplaması yok).
	d.querySelectorAll('[data-pa-slider]').forEach((sl) => {
		const track = sl.querySelector('[data-pa-track]');
		if (!track) return;
		const slides = Array.from(track.children);
		if (!slides.length) return;
		const dots = Array.from(sl.querySelectorAll('[data-pa-dot]'));
		const pos = (el) => el.offsetLeft - slides[0].offsetLeft;
		const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
		let idx = 0;
		let shown = -1;
		const mark = () => {
			if (shown === idx) return;
			if (dots[shown]) dots[shown].setAttribute('aria-current', 'false');
			if (dots[idx]) dots[idx].setAttribute('aria-current', 'true');
			shown = idx;
		};
		const go = (i) => {
			if (i >= slides.length || (i > idx && atEnd())) i = 0;
			if (i < 0) i = slides.length - 1;
			idx = i;
			mark();
			track.scrollTo({ left: pos(slides[idx]), behavior: reduced ? 'auto' : 'smooth' });
		};
		sl.querySelectorAll('[data-pa-step]').forEach((b) => b.addEventListener('click', () => go(idx + Number(b.getAttribute('data-pa-step')))));
		dots.forEach((b, i) => b.addEventListener('click', () => go(i)));
		let raf = 0;
		track.addEventListener('scroll', () => {
			if (raf) return;
			raf = requestAnimationFrame(() => {
				raf = 0;
				const x = track.scrollLeft;
				let best = 0;
				for (let k = 1; k < slides.length; k++) if (Math.abs(pos(slides[k]) - x) < Math.abs(pos(slides[best]) - x)) best = k;
				idx = best;
				mark();
			});
		}, { passive: true });
		if (reduced || slides.length < 2 || sl.getAttribute('data-pa-auto') === '0') return;
		let hold = false;
		let visible = false;
		let timer = 0;
		const tick = () => { if (!hold && visible && !d.hidden) go(idx + 1); };
		const run = () => { clearInterval(timer); timer = visible ? setInterval(tick, 6000) : 0; };
		sl.addEventListener('mouseenter', () => { hold = true; });
		sl.addEventListener('mouseleave', () => { hold = false; });
		sl.addEventListener('focusin', () => { hold = true; });
		sl.addEventListener('focusout', () => { hold = false; });
		sl.addEventListener('pointerdown', () => { hold = true; }, { passive: true });
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { threshold: 0.4 }).observe(sl);
		}
	});

	// Liste görünümü (ızgara/liste): tercih tarayıcıda hatırlanır.
	const list = d.querySelector('[data-pa-list]');
	if (list) {
		const btns = d.querySelectorAll('[data-pa-view]');
		const apply = (v) => {
			list.classList.toggle('pa-grid--list', v === 'list');
			btns.forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-pa-view') === v)));
		};
		let saved = '';
		try { saved = localStorage.getItem('pa-view') || ''; } catch (e) { /* özel pencere */ }
		apply(saved === 'list' || saved === 'grid' ? saved : (list.getAttribute('data-pa-list') || 'grid'));
		btns.forEach((b) => b.addEventListener('click', () => {
			const v = b.getAttribute('data-pa-view');
			apply(v);
			try { localStorage.setItem('pa-view', v); } catch (e) { /* yok say */ }
		}));
	}

	// Galeri: küçük görsel → ana görsel.
	d.querySelectorAll('[data-pa-gal]').forEach((gal) => {
		const main = gal.querySelector('[data-pa-gal-main]');
		if (!main) return;
		gal.addEventListener('click', (ev) => {
			const b = ev.target instanceof Element ? ev.target.closest('[data-pa-thumb]') : null;
			if (!b) return;
			const src = b.getAttribute('data-src');
			if (!src || !/^https?:\/\//i.test(src)) return;
			main.setAttribute('src', src);
			const set = b.getAttribute('data-srcset');
			if (set) main.setAttribute('srcset', set); else main.removeAttribute('srcset');
			gal.querySelectorAll('[data-pa-thumb]').forEach((x) => x.setAttribute('aria-current', String(x === b)));
		});
	});

	// YouTube kapağı → youtube-nocookie gömmesi (sayfa açılışında üçüncü taraf yükü yok). auto=true: görünürken sessiz (mute=1).
	const ytFrame = (b, auto) => {
		const id = b.getAttribute('data-pa-yt') || '';
		if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
		const f = d.createElement('iframe');
		f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1' + (auto ? '&mute=1' : '');
		f.title = b.getAttribute('data-title') || '';
		f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
		f.allowFullscreen = true;
		f.className = 'pa-vp__media';
		b.replaceWith(f);
		return f;
	};
	const covers = new Map(); // sahne → özgün YouTube kapağı (durdururken geri konur)
	d.addEventListener('click', (ev) => {
		const b = ev.target instanceof Element ? ev.target.closest('button[data-pa-yt]') : null;
		if (!b) return;
		const s = b.closest('[data-pa-vs]');
		if (s) covers.set(s, b);
		ytFrame(b, false);
	});

	// Ürün videoları galerisi: liste → ana oynatıcı; ilk video görünürken sessiz otomatik (reduced-motion'da asla).
	d.querySelectorAll('[data-pa-vp]').forEach((vp) => {
		const slides = Array.from(vp.querySelectorAll('[data-pa-vs]'));
		const items = Array.from(vp.querySelectorAll('[data-pa-vi]'));
		// HLS: tarayıcı yerel oynatabiliyorsa (Safari) "platformda izle" bağlantısı yerine <video>.
		const probe = d.createElement('video');
		if (probe.canPlayType && probe.canPlayType('application/vnd.apple.mpegurl')) {
			vp.querySelectorAll('a[data-pa-hls]').forEach((a) => {
				const src = a.getAttribute('data-pa-hls') || '';
				if (!/^https:\/\//i.test(src)) return;
				const v = d.createElement('video');
				v.className = 'pa-vp__media';
				v.controls = true; v.preload = 'none'; v.playsInline = true; v.src = src;
				const img = a.querySelector('img');
				if (img) v.poster = img.getAttribute('src') || '';
				a.replaceWith(v);
			});
		}
		const stop = (s) => {
			s.querySelectorAll('video').forEach((v) => { try { v.pause(); } catch (e) { /* yok say */ } });
			const f = s.querySelector('iframe');
			if (f && covers.has(s)) f.replaceWith(covers.get(s));
		};
		const play = (i, auto) => {
			slides.forEach((s, k) => { if (k !== i) { stop(s); s.hidden = true; } });
			items.forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
			const s = slides[i];
			if (!s) return;
			s.hidden = false;
			const v = s.querySelector('video');
			if (v) {
				v.muted = auto;
				const p = v.play();
				if (p && p.catch) p.catch(() => { /* tarayıcı engelledi; kullanıcı denetimlerle başlatır */ });
				return;
			}
			const b = s.querySelector('button[data-pa-yt]');
			if (b) { covers.set(s, b); ytFrame(b, auto); }
		};
		items.forEach((b, k) => b.addEventListener('click', () => play(k, false)));
		if (vp.getAttribute('data-autoplay') === '1' && !reduced && 'IntersectionObserver' in window) {
			const io = new IntersectionObserver((entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				io.disconnect();
				// Kullanıcı zaten bir şey başlattıysa dokunma.
				if (vp.querySelector('iframe') || Array.from(vp.querySelectorAll('video')).some((v) => !v.paused)) return;
				play(0, true);
			}, { threshold: 0.5 });
			io.observe(vp);
		}
	});

	// Mobil yapışkan çubuk: üstteki bağlantı yukarı kaydırılıp ekrandan çıkınca görünür.
	const bar = d.querySelector('[data-pa-sbar]');
	const cta = d.querySelector('[data-pa-cta]');
	if (bar && cta && 'IntersectionObserver' in window) {
		new IntersectionObserver(([e]) => {
			bar.hidden = e.isIntersecting || e.boundingClientRect.top > 0;
		}).observe(cta);
	}

	// "Bu sayfada": görünen bölümü vurgula.
	const nav = d.querySelector('.pa-pd__nav');
	if (nav && 'IntersectionObserver' in window) {
		const links = new Map();
		nav.querySelectorAll(':scope > ol > li > a[href^="#"]').forEach((a) => {
			const s = d.getElementById(a.getAttribute('href').slice(1));
			if (s) links.set(s, a);
		});
		const io = new IntersectionObserver((entries) => {
			entries.forEach((e) => {
				if (!e.isIntersecting) return;
				links.forEach((a) => a.classList.remove('is-active'));
				const a = links.get(e.target);
				if (a) a.classList.add('is-active');
			});
		}, { rootMargin: '-30% 0px -60% 0px' });
		links.forEach((_, s) => io.observe(s));
	}

	// Ölçüm kodları (measure.delay): ilk etkileşimde ya da 4 sn sonra <script type="text/plain" data-pa-delay> → gerçek betik.
	const delayed = d.querySelectorAll('script[type="text/plain"][data-pa-delay]');
	if (delayed.length) {
		let fired = false;
		const evs = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'mousemove'];
		const fire = () => {
			if (fired) return;
			fired = true;
			evs.forEach((e) => window.removeEventListener(e, fire, { passive: true }));
			delayed.forEach((o) => {
				const s = d.createElement('script');
				const src = o.getAttribute('data-src');
				if (src) { if (!/^https:\/\//i.test(src)) return; s.src = src; s.async = true; } else { s.text = o.text; }
				o.replaceWith(s);
			});
		};
		evs.forEach((e) => window.addEventListener(e, fire, { passive: true, once: true }));
		setTimeout(fire, 4000);
	}

	// Reklam alanları (ads.lazy): <template> içindeki birim kodu alan ekrana ~600 px yaklaşınca canlanır; adsbygoogle.js ilk
	// alanda (otomatik reklamlarda ilk etkileşimde / 4 sn sonra) TEK kez yüklenir. Birim kodundaki yükleyici atılır.
	const cfg = window.paAds;
	let libOn = false;
	const lib = () => {
		if (libOn || !cfg || !/^https:\/\/pagead2\.googlesyndication\.com\//.test(cfg.src || '')) return;
		libOn = true;
		const s = d.createElement('script');
		s.async = true; s.src = cfg.src; s.crossOrigin = 'anonymous';
		d.head.appendChild(s);
	};
	const live = (box) => {
		const t = box.querySelector('template');
		if (!t) return;
		const frag = t.content.cloneNode(true);
		t.remove();
		frag.querySelectorAll('script').forEach((o) => {
			if (/adsbygoogle\.js/i.test(o.getAttribute('src') || '')) { o.remove(); return; }
			const s = d.createElement('script');
			Array.from(o.attributes).forEach((a) => s.setAttribute(a.name, a.value));
			s.text = o.text;
			o.replaceWith(s);
		});
		lib();
		box.appendChild(frag);
		box.classList.add('is-live');
	};
	const boxes = d.querySelectorAll('[data-pa-ad]');
	if (boxes.length) {
		if ('IntersectionObserver' in window) {
			const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); live(e.target); } }), { rootMargin: '600px 0px' });
			boxes.forEach((b) => io.observe(b));
		} else {
			boxes.forEach(live);
		}
	}
	if (cfg && cfg.auto) {
		const evs2 = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
		const go2 = () => { evs2.forEach((e) => window.removeEventListener(e, go2)); lib(); };
		evs2.forEach((e) => window.addEventListener(e, go2, { passive: true, once: true }));
		setTimeout(go2, 4000);
	}
})();
