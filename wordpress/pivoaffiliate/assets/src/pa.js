/* PivoAffiliate — tek betik (defer, jQuery yok). Kullanıcı verisi DOM'a yalnız öznitelik/textContent ile yazılır. */
(() => {
	const d = document;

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
	};
	toggles.forEach((btn) => {
		btn.addEventListener('click', () => {
			const t = d.getElementById(btn.getAttribute('data-pa-toggle'));
			if (!t) return;
			const open = !t.classList.contains('is-open');
			toggles.forEach((o) => { if (o !== btn) close(o); });
			t.classList.toggle('is-open', open);
			btn.setAttribute('aria-expanded', String(open));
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
	const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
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
})();
