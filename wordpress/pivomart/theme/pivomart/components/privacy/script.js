/* Bu cihazdaki izinler: çerezler (pm_consent), PivoXML alışveriş analizi (vst_live_consent), tarayıcı bildirimleri.
 * Hesabım → Gizlilik ve izinler ile footer'daki "Gizlilik tercihleri" penceresi aynı satırları kullanır. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	var ls = {
		get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
		set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* gizli sekme */ } },
		del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
	};
	var t = function (k) { return PM.t ? PM.t(k) : ''; };
	var secure = location.protocol === 'https:' ? '; Secure' : '';

	var perms = {
		cookies: {
			// Kısmi izin (yalnız analiz / yalnız reklam) "açık" sayılır; buradan kapatınca hepsi kapanır.
			state: function () { var v = ls.get('pm_consent'); return Promise.resolve(v === 'necessary' ? 'off' : v ? 'on' : 'unset'); },
			set: function (on) {
				if (PM.consent) PM.consent({ analytics: on, marketing: on });
				else {
					ls.set('pm_consent', on ? 'all' : 'necessary'); ls.set('pm_cookie_ok', '1');
					if (window.gtag) { var g = on ? 'granted' : 'denied'; window.gtag('consent', 'update', { ad_storage: g, ad_user_data: g, ad_personalization: g, analytics_storage: g }); }
					if (PM.emit) PM.emit('pm:consent', { all: on });
				}
				var bar = document.querySelector('[data-pm-c="cookie-notice"]'); if (bar) bar.hidden = true;
				return Promise.resolve();
			}
		},
		live: {
			state: function () { var v = ls.get('vst_live_consent'); return Promise.resolve(v === 'yes' ? 'on' : v === 'no' ? 'off' : 'unset'); },
			set: function (on) {
				if (on) {
					// İzni PivoXML'in kendi penceresi sorar (sayfa yenilenince).
					ls.del('vst_live_consent');
					document.cookie = 'vst_live_permission=; path=/; max-age=0; SameSite=Lax' + secure;
				} else {
					ls.set('vst_live_consent', 'no');
					ls.set('vst_live_forget_pending', '1'); // PivoXML toplanan veriyi bir sonraki sayfada siler.
					document.cookie = 'vst_live_permission=no; path=/; max-age=31536000; SameSite=Lax' + secure;
					var b = document.querySelector('.vst-live-revoke'); if (b) b.remove();
				}
				return Promise.resolve();
			}
		},
		push: {
			state: function () { return PM.push ? PM.push.state() : Promise.resolve('unsupported'); },
			set: function (on) { return PM.push ? (on ? PM.push.on() : PM.push.off()) : Promise.resolve(); }
		}
	};

	function paint(row) {
		var p = perms[row.getAttribute('data-pm-perm')];
		var st = row.querySelector('.pm-priv__state'), btn = row.querySelector('button');
		if (!p) return;
		p.state().then(function (s) {
			st.textContent = t({ on: 'priv_state_on', off: 'priv_state_off', unset: 'priv_state_unset', blocked: 'priv_state_blocked', unsupported: 'priv_state_unsup' }[s]);
			st.className = 'pm-priv__state' + (s === 'on' ? ' is-on' : '');
			var can = s === 'on' || s === 'off' || s === 'unset';
			btn.hidden = !can;
			btn.textContent = s === 'on' ? t('priv_revoke') : t('priv_grant');
			btn.className = 'pm-btn pm-btn--sm' + (s === 'on' ? '' : ' pm-btn--primary');
			btn.onclick = function () {
				btn.disabled = true;
				p.set(s !== 'on').then(function () { btn.disabled = false; paint(row); if (PM.toast) PM.toast(t(s === 'on' ? 'priv_done_off' : 'priv_done_on')); })
					.catch(function () { btn.disabled = false; paint(row); });
			};
		});
	}
	PM.c.privacy = function (list) { list.querySelectorAll('[data-pm-perm]').forEach(paint); };

	// Footer: "Gizlilik tercihleri" penceresi.
	var modal = null, last = null;
	function close() { if (!modal) return; modal.remove(); modal = null; document.removeEventListener('keydown', esc); if (last) last.focus(); }
	function esc(e) { if (e.key === 'Escape') close(); }
	document.addEventListener('click', function (e) {
		var open = e.target.closest('[data-pm-privacy]');
		if (open) {
			e.preventDefault();
			var tpl = document.getElementById('pm-priv-tpl');
			if (!tpl || modal) return;
			last = open;
			modal = tpl.content.firstElementChild.cloneNode(true);
			document.body.appendChild(modal);
			PM.c.privacy(modal);
			var x = modal.querySelector('[data-pm-priv-close]'); if (x) x.focus();
			document.addEventListener('keydown', esc);
			return;
		}
		if (modal && (e.target.closest('[data-pm-priv-close]') || e.target === modal)) close();
	});
})();
