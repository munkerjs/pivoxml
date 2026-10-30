/* IBAN kopyala. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['bank-accounts'] = function (root) {
		root.addEventListener('click', function (e) {
			var b = e.target.closest('.pm-bank__copy');
			if (!b) return;
			var iban = b.getAttribute('data-iban');
			var done = function () {
				var s = b.querySelector('span');
				s.textContent = PM.t('cmp_bank_copied') || 'Kopyalandı';
				b.classList.add('is-ok');
				var m = PM.t('cmp_bank_toast'); if (m) PM.toast(m);
				setTimeout(function () { s.textContent = PM.t('cmp_bank_copy') || 'IBAN\'ı kopyala'; b.classList.remove('is-ok'); }, 2200);
			};
			if (navigator.clipboard) navigator.clipboard.writeText(iban).then(done, function () { PM.toast(iban); });
			else PM.toast(iban);
		});
	};
})();
