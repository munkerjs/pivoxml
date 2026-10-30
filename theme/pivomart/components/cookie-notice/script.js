/* Çerez şeridi: "Kabul et" (analiz + reklam çerezleri) / "Yalnız gerekli". Seçim Google İzin Modu'na iletilir. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['cookie-notice'] = function (el) {
		var v = null;
		try { v = localStorage.getItem('pm_consent') || (localStorage.getItem('pm_cookie_ok') === '1' ? 'all' : null); } catch (e) { v = null; }
		if (v) return;
		el.hidden = false;
		el.addEventListener('click', function (e) {
			var b = e.target.closest('[data-pm-consent]');
			if (!b) return;
			var all = b.getAttribute('data-pm-consent') === 'all';
			try { localStorage.setItem('pm_consent', all ? 'all' : 'necessary'); localStorage.setItem('pm_cookie_ok', '1'); } catch (err) { /* yok */ }
			if (window.gtag) {
				var g = all ? 'granted' : 'denied';
				window.gtag('consent', 'update', { ad_storage: g, ad_user_data: g, ad_personalization: g, analytics_storage: g });
			}
			el.hidden = true;
			PM.emit('pm:consent', { all: all });
		});
	};
})();
