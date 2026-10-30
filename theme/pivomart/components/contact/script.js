/* İletişim: harita yalnız tıklanınca yüklenir (hız + gizlilik: Google çerezleri izinsiz yüklenmez). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c.contact = function (root) {
		var map = root.querySelector('.pm-contact__map[data-src]');
		if (!map) return;
		var src = map.getAttribute('data-src') || '';
		if (!/^https:\/\/(maps|www)\.google\.com\/maps/.test(src)) return; // Adres sunucuda kuruldu; yalnız Google Haritalar.
		map.querySelector('button').addEventListener('click', function () {
			var f = PM.el('iframe', { src: src, title: PM.t('cmp_ct_map_title') || 'Harita', loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', allowfullscreen: '' });
			map.textContent = '';
			map.classList.add('is-on');
			map.appendChild(f);
		});
	};
})();
