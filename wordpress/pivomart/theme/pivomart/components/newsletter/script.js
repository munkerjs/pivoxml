/* Bülten aboneliği: REST ile kayıt (önbellekli sayfada da çalışır; nonce yerine sunucuda aynı kaynak denetimi). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.on('submit', '[data-pm-nl]', function (e, f) {
		e.preventDefault();
		var msg = f.querySelector('.pm-nl__msg');
		var email = f.querySelector('[name="email"]').value.trim();
		var btn = f.querySelector('button');
		msg.className = 'pm-nl__msg is-err';
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = PM.t('nl_err_email') || 'Geçerli bir e-posta adresi girin.'; return; }
		if (!f.querySelector('[name="consent"]').checked) { msg.textContent = PM.t('nl_err_consent') || 'Abonelik için onay kutusunu işaretleyin.'; return; }
		btn.setAttribute('aria-busy', 'true');
		btn.disabled = true;
		fetch(f.getAttribute('data-pm-nl'), {
			method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: email, consent: true, source: f.querySelector('[name="source"]').value, website: f.querySelector('[name="website"]').value })
		}).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); }).then(function (res) {
			btn.removeAttribute('aria-busy');
			btn.disabled = false;
			msg.className = 'pm-nl__msg ' + (res.ok ? 'is-ok' : 'is-err');
			msg.textContent = res.ok ? res.d.message : (res.d.message || PM.cfg.i18n.error);
			if (res.ok) { f.querySelector('.pm-nl__row').hidden = true; f.querySelector('.pm-nl__consent').hidden = true; }
		}).catch(function () { btn.removeAttribute('aria-busy'); btn.disabled = false; msg.textContent = PM.cfg.i18n.error; });
	});
})();
