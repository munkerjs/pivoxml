(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['cookie-notice'] = function (el) {
		var seen = false;
		try { seen = localStorage.getItem('pm_cookie_ok') === '1'; } catch (e) { seen = false; }
		if (seen) return;
		el.hidden = false;
		el.querySelector('[data-pm-cookie-ok]').addEventListener('click', function () {
			try { localStorage.setItem('pm_cookie_ok', '1'); } catch (e) { /* yok */ }
			el.hidden = true;
		});
	};
})();
