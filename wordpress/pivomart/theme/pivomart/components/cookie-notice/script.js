/* Çerez izni: "Kabul et" (analiz + reklam), "Yalnız gerekli" ya da "Tercihler" ile ayrı ayrı. Değer (pm_consent):
   all | necessary | analytics | marketing. Seçim Google İzin Modu v2'ye iletilir (inc/woo/tracking.php varsayılanı). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.consent = function (v) { // { analytics, marketing } → değer; tek yerden (çerez kutusu + Gizlilik tercihleri).
		var a = !!v.analytics, m = !!v.marketing, val = a && m ? 'all' : a ? 'analytics' : m ? 'marketing' : 'necessary';
		try { localStorage.setItem('pm_consent', val); localStorage.setItem('pm_cookie_ok', '1'); } catch (err) { /* yok */ }
		if (window.gtag) {
			var g = function (on) { return on ? 'granted' : 'denied'; };
			window.gtag('consent', 'update', { ad_storage: g(m), ad_user_data: g(m), ad_personalization: g(m), analytics_storage: g(a) });
		}
		if (PM.emit) PM.emit('pm:consent', { all: a && m, analytics: a, marketing: m, value: val });
		return val;
	};
	PM.c['cookie-notice'] = function (el) {
		var v = null;
		try { v = localStorage.getItem('pm_consent') || (localStorage.getItem('pm_cookie_ok') === '1' ? 'all' : null); } catch (e) { v = null; }
		if (v) return;
		el.hidden = false;
		var prefs = el.querySelector('.pm-cookie__prefs');
		el.addEventListener('click', function (e) {
			var b = e.target.closest('[data-pm-consent]');
			if (!b) return;
			var k = b.getAttribute('data-pm-consent');
			if (k === 'prefs') {
				if (!prefs) return;
				prefs.hidden = !prefs.hidden;
				b.setAttribute('aria-expanded', prefs.hidden ? 'false' : 'true');
				el.classList.toggle('is-prefs', !prefs.hidden);
				var save = el.querySelector('[data-pm-consent="save"]');
				if (save) { save.hidden = prefs.hidden; b.hidden = !prefs.hidden; }
				return;
			}
			var on = function (n) { var c = el.querySelector('[data-pm-ck="' + n + '"]'); return !!(c && c.checked); };
			PM.consent(k === 'all' ? { analytics: true, marketing: true } : k === 'save' ? { analytics: on('analytics'), marketing: on('marketing') } : {});
			el.hidden = true;
		});
	};
})();
