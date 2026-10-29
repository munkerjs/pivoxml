/* Ürün vitrini: sekmeler + kaydırıcı (rail). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	document.addEventListener('click', function (e) {
		var b = e.target.closest && e.target.closest('.pm-show__tabs [role="tab"]');
		if (!b) return;
		var box = b.closest('.pm-show');
		box.querySelectorAll('.pm-show__tabs [role="tab"]').forEach(function (t) {
			var on = t === b;
			t.setAttribute('aria-selected', on ? 'true' : 'false');
			var panel = document.getElementById(t.getAttribute('aria-controls'));
			if (panel) { panel.hidden = !on; if (on) PM.scan(panel); }
		});
	});
})();
