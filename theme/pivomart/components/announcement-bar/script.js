/* Duyuru şeridi: sepette ürün varsa "Ücretsiz kargoya X kaldı" / "Kargonuz bedava!" */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['announcement-bar'] = function (el) {
		var t = el.querySelector('.pm-ann__t');
		if (!t) return;
		var original = t.textContent;
		document.addEventListener('pm:cart', function (e) {
			var d = e.detail && e.detail.data;
			var p = d && d.progress;
			if (!d || !d.count || !p) { t.textContent = original; el.classList.remove('is-free'); return; }
			if (p.state === 'free') { t.textContent = 'Tebrikler, kargonuz bedava!'; el.classList.add('is-free'); }
			else { t.textContent = 'Ücretsiz kargoya ' + p.remaining_text + ' kaldı'; el.classList.remove('is-free'); }
		});
	};
})();
