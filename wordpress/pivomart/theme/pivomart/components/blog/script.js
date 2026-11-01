/* Blog: yazı sayfasında okuma ilerleme çubuğu (Pivomart → Blog → okuma ilerleme çubuğu). */
(function () {
	'use strict';
	var bar = document.querySelector('.pm-progress');
	var body = document.querySelector('.pm-article__body');
	if (!bar || !body) return;
	var raf = 0;
	var upd = function () {
		raf = 0;
		var r = body.getBoundingClientRect(), h = r.height - window.innerHeight * 0.6;
		bar.style.setProperty('--pm-p', String(Math.max(0, Math.min(1, h > 0 ? -r.top / h : 1))));
	};
	window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true });
	upd();
})();
