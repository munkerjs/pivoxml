(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['hero-slider'] = function (el) {
		var track = el.querySelector('.pm-hero__track');
		var slides = [].slice.call(track.children);
		var dots = [].slice.call(el.querySelectorAll('.pm-hero__dots button'));
		if (slides.length < 2) return;
		var cur = 0, timer = null, delay = Number(el.getAttribute('data-autoplay')) * 1000;
		var go = function (i) { cur = (i + slides.length) % slides.length; track.scrollTo({ left: slides[cur].offsetLeft, behavior: 'smooth' }); };
		var mark = function () {
			var i = Math.round(track.scrollLeft / track.clientWidth);
			cur = i;
			dots.forEach(function (d, k) { d.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
		};
		track.addEventListener('scroll', function () { clearTimeout(track._t); track._t = setTimeout(mark, 80); }, { passive: true });
		dots.forEach(function (d) { d.addEventListener('click', function () { go(Number(d.getAttribute('data-i'))); }); });
		el.querySelector('.pm-hero__prev').addEventListener('click', function () { go(cur - 1); });
		el.querySelector('.pm-hero__next').addEventListener('click', function () { go(cur + 1); });
		var play = function () { if (delay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) { clearInterval(timer); timer = setInterval(function () { go(cur + 1); }, delay); } };
		el.addEventListener('mouseenter', function () { clearInterval(timer); });
		el.addEventListener('mouseleave', play);
		el.addEventListener('focusin', function () { clearInterval(timer); });
		document.addEventListener('visibilitychange', function () { if (document.hidden) clearInterval(timer); else play(); });
		play();
	};
})();
