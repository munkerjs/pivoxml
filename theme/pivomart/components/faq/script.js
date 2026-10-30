/* SSS: konu sekmeleri + anlık arama (yalnız görünürlük değişir; içerik sunucudan). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c.faq = function (root) {
		var items = [].slice.call(root.querySelectorAll('.pm-faq__item'));
		var none = root.querySelector('.pm-faq__none');
		var input = root.querySelector('.pm-faq__search input');
		var cat = '';
		var norm = function (s) { return (s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i'); };
		var apply = function () {
			var q = input ? norm(input.value.trim()) : '';
			var shown = 0;
			items.forEach(function (it) {
				var ok = (!cat || it.getAttribute('data-cat') === cat) && (!q || norm(it.textContent).indexOf(q) !== -1);
				it.hidden = !ok;
				if (ok) shown++;
			});
			none.hidden = shown > 0;
		};
		root.querySelectorAll('.pm-faq__tabs button').forEach(function (b) {
			b.addEventListener('click', function () {
				cat = b.getAttribute('data-cat');
				root.querySelectorAll('.pm-faq__tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
				apply();
			});
		});
		if (input) input.addEventListener('input', apply);
	};
})();
