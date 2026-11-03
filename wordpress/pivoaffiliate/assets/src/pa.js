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

	// YouTube: tıklayınca youtube-nocookie gömmesi (sayfa açılışında üçüncü taraf yükü yok).
	d.addEventListener('click', (ev) => {
		const b = ev.target instanceof Element ? ev.target.closest('[data-pa-yt]') : null;
		if (!b) return;
		const id = b.getAttribute('data-pa-yt') || '';
		if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
		const f = d.createElement('iframe');
		f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
		f.title = b.getAttribute('data-title') || '';
		f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
		f.allowFullscreen = true;
		f.className = 'pa-vid__media';
		b.replaceWith(f);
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
