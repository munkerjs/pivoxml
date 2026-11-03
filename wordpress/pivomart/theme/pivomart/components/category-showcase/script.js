/* Kategori vitrini — slider varyantı (variants/slider.php). Kaydırma CSS scroll-snap ile; bu betik oklar, noktalar,
 * otomatik geçiş (fare üzerinde/odakta/sekme gizliyken/ekran dışındayken duraklar; prefers-reduced-motion'da kapalı),
 * döngü ve klavye (← →) ekler. Izgara varyantlarında data-pm-c olmadığı için çalışmaz. */
import { pages, startOf, pageOf, step } from './slider.js';

(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['category-showcase'] = function (root) {
		var list = root.querySelector('.pm-cats__list');
		if (!list || !list.children.length) return;
		var items = list.children, n = items.length;
		var prev = root.querySelector('.pm-cats__prev'), next = root.querySelector('.pm-cats__next');
		var dots = root.querySelector('.pm-cats__dots'), pause = root.querySelector('.pm-cats__pause');
		var loop = root.hasAttribute('data-loop');
		var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		var delay = reduce ? 0 : Number(root.getAttribute('data-autoplay')) || 0;
		var timer = null, stopped = false, hover = false, focus = false, seen = true;

		// Ölçüler: adım = öğe genişliği + boşluk; görünen öğe = (görünür genişlik + boşluk) / adım.
		var pitch = function () { return n > 1 ? items[1].offsetLeft - items[0].offsetLeft : list.clientWidth || 1; };
		var per = function () {
			var p = pitch();
			var gap = n > 1 ? p - items[0].offsetWidth : 0;
			return p > 0 ? Math.max(1, Math.round((list.clientWidth + gap) / p)) : 1;
		};
		var atEnd = function () { return list.scrollLeft + list.clientWidth >= list.scrollWidth - 4; };
		var cur = function () { return pageOf(Math.round(list.scrollLeft / pitch()), n, per(), atEnd()); };
		var go = function (page) {
			var i = startOf(page, n, per());
			list.scrollTo({ left: items[i].offsetLeft - items[0].offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
		};
		var move = function (dir) { go(step(cur(), dir, pages(n, per()), loop)); };

		var paint = function () {
			var total = pages(n, per()), c = cur(), fits = total < 2;
			root.classList.toggle('is-static', fits);
			if (prev) prev.disabled = fits || (!loop && list.scrollLeft < 4);
			if (next) next.disabled = fits || (!loop && atEnd());
			if (dots) {
				dots.hidden = fits;
				if (dots.children.length !== total) {
					dots.textContent = '';
					var tpl = dots.getAttribute('data-dot') || '';
					for (var k = 0; k < total; k++) {
						var d = document.createElement('button');
						d.type = 'button';
						d.className = 'pm-cats__dot';
						d.setAttribute('aria-label', tpl.split('{n}').join(String(k + 1)));
						d.setAttribute('data-i', String(k));
						dots.appendChild(d);
					}
				}
				[].forEach.call(dots.children, function (d, k) { d.setAttribute('aria-current', k === c ? 'true' : 'false'); });
			}
			if (pause) pause.hidden = !delay || fits;
		};

		/* Otomatik geçiş: döngü kapalıysa son sayfada durur. */
		var halt = function () { clearInterval(timer); timer = null; };
		var play = function () {
			halt();
			if (!delay || stopped || hover || focus || !seen || document.hidden) return;
			timer = setInterval(function () {
				var total = pages(n, per()), c = cur();
				if (total < 2) return;
				if (!loop && c >= total - 1) { halt(); return; }
				go(step(c, 1, total, true));
			}, delay);
		};

		if (prev) prev.addEventListener('click', function () { move(-1); });
		if (next) next.addEventListener('click', function () { move(1); });
		if (dots) dots.addEventListener('click', function (e) {
			var d = e.target.closest && e.target.closest('.pm-cats__dot');
			if (d) go(Number(d.getAttribute('data-i')) || 0);
		});
		if (pause) pause.addEventListener('click', function () {
			stopped = !stopped;
			pause.classList.toggle('is-paused', stopped);
			pause.setAttribute('aria-label', pause.getAttribute(stopped ? 'data-play' : 'data-pause') || '');
			play();
		});
		root.addEventListener('keydown', function (e) {
			if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !list.contains(e.target)) return;
			e.preventDefault();
			move(e.key === 'ArrowLeft' ? -1 : 1);
		});
		root.addEventListener('mouseenter', function () { hover = true; halt(); });
		root.addEventListener('mouseleave', function () { hover = false; play(); });
		root.addEventListener('focusin', function () { focus = true; halt(); });
		root.addEventListener('focusout', function (e) { if (!root.contains(e.relatedTarget)) { focus = false; play(); } });
		document.addEventListener('visibilitychange', play);
		if (delay && 'IntersectionObserver' in window) {
			new IntersectionObserver(function (en) { seen = en[0].isIntersecting; play(); }).observe(root);
		}

		var raf = 0;
		var later = function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; paint(); }); };
		list.addEventListener('scroll', later, { passive: true });
		window.addEventListener('resize', later, { passive: true });
		paint();
		play();
	};
})();
