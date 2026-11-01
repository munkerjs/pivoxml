/* Giriş / üye ol: sekmeler, şifre göster, çekmecede formun tembel yüklenmesi ve sayfa yenilenmeden gönderim.
   Gönderimi WooCommerce'in form işleyicisi yapar; başarıda yönlendirme izlenir, hatada Woo'nun mesajı düz metin olarak gösterilir. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};

	PM.c.auth = function (root) {
		var show = function (tab) {
			root.setAttribute('data-active', tab);
			root.querySelectorAll('.pm-auth__tab').forEach(function (t) { t.setAttribute('aria-selected', t.getAttribute('data-tab') === tab ? 'true' : 'false'); });
			root.querySelectorAll('.pm-auth__pane').forEach(function (p) { p.hidden = p.id.slice(-tab.length - 5) !== 'pane-' + tab; });
			var msg = root.querySelector('.pm-auth__msg');
			if (msg) msg.hidden = true;
			var f = root.querySelector('.pm-auth__pane:not([hidden]) input:not([type="hidden"])');
			if (f && root.closest('.pm-drawer')) f.focus({ preventScroll: true });
		};
		root.addEventListener('click', function (e) {
			var t = e.target.closest('[data-tab]');
			if (t) { e.preventDefault(); show(t.getAttribute('data-tab')); return; }
			var eye = e.target.closest('.pm-pass__t');
			if (eye) {
				var inp = eye.parentNode.querySelector('input');
				var on = inp.type === 'password';
				inp.type = on ? 'text' : 'password';
				eye.setAttribute('aria-pressed', on ? 'true' : 'false');
				eye.setAttribute('aria-label', on ? PM.t('acc_pass_hide') : PM.t('acc_pass_show'));
				eye.textContent = '';
				eye.appendChild(PM.icon(on ? 'eye-off' : 'eye'));
			}
		});
		// Çekmecede: sayfa yenilenmeden gönder.
		if (!root.closest('.pm-drawer')) return;
		root.addEventListener('submit', function (e) {
			var form = e.target;
			if (!window.fetch || !window.FormData) return;
			e.preventDefault();
			var btn = form.querySelector('[type="submit"]');
			var fd = new FormData(form);
			if (btn && btn.name) fd.append(btn.name, btn.value);
			if (btn) btn.setAttribute('aria-busy', 'true');
			var msg = root.querySelector('.pm-auth__msg');
			msg.hidden = true;
			fetch(form.action, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function (r) {
				if (r.redirected) { location.href = r.url; return null; }
				return r.text();
			}).then(function (html) {
				if (html === null) return;
				var doc = new DOMParser().parseFromString(html, 'text/html');
				var errs = [].slice.call(doc.querySelectorAll('.woocommerce-error li, .woocommerce-error[role="alert"]'))
					.map(function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); })
					.filter(function (t, i, a) { return t && a.indexOf(t) === i; });
				if (btn) btn.removeAttribute('aria-busy');
				if (!errs.length) { location.reload(); return; }
				msg.textContent = '';
				errs.forEach(function (t) { msg.appendChild(PM.el('p', null, t)); });
				msg.hidden = false;
				// Woo yeni nonce üretir; yanıttaki taze değeri al (tekrar denemede geçersiz nonce olmasın).
				form.querySelectorAll('input[type="hidden"][name$="-nonce"]').forEach(function (n) {
					var fresh = doc.querySelector('input[name="' + n.name + '"]');
					if (fresh) n.value = fresh.value;
				});
			}).catch(function () {
				if (btn) btn.removeAttribute('aria-busy');
				form.submit();
			});
		});
	};

	PM.c['account-drawer'] = function (root) {
		var box = root.querySelector('.pm-ad__form');
		var loaded = false;
		var load = function (tab) {
			if (loaded) { var t = box.querySelector('[data-tab="' + tab + '"]'); if (t) t.click(); return; }
			loaded = true;
			var url = PM.withParam(PM.withParam(PM.wcAjax('pm_auth_form'), 'tab', tab), 'r', location.href.split('#')[0]);
			fetch(url, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
				.then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
				.then(function (d) {
					if (d.logged_in) { location.reload(); return; }
					// Kendi sunucumuzun ürettiği form işaretlemesi (kullanıcı verisi içermez).
					var doc = new DOMParser().parseFromString(d.html || '', 'text/html');
					var auth = doc.querySelector('.pm-auth');
					if (!auth) throw new Error('form');
					box.textContent = '';
					box.appendChild(document.importNode(auth, true));
					PM.scan(box);
					var f = box.querySelector('.pm-auth__pane:not([hidden]) input:not([type="hidden"])');
					if (f) f.focus({ preventScroll: true });
				})
				.catch(function () { loaded = false; });
		};
		document.addEventListener('pm:drawer-open', function (e) {
			if (e.detail.id === 'account') load(e.detail.tab || 'login');
		});
	};
})();
