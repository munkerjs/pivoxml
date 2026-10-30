/* İletişim: harita yalnız tıklanınca yüklenir (hız + gizlilik: Google çerezleri izinsiz yüklenmez). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c.contact = function (root) {
		var map = root.querySelector('.pm-contact__map');
		if (!map) return;
		map.querySelector('button').addEventListener('click', function () {
			var f = PM.el('iframe', { src: 'https://maps.google.com/maps?q=' + encodeURIComponent(map.getAttribute('data-q')) + '&output=embed', title: PM.t('cmp_ct_map_title') || 'Harita', loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade' });
			map.textContent = '';
			map.classList.add('is-on');
			map.appendChild(f);
		});
	};
})();
