/* Favoriler çekmecesi: açılınca (ve favori değişince) liste sunucudan düz veriyle gelir; metinler textContent ile.
   Sepete ekleme WooCommerce Store API ile (paketli üründe en az adet). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['wishlist-drawer'] = function (root) {
		var list = root.querySelector('.pm-wd__list');
		var empty = root.querySelector('.pm-wd__empty');
		var foot = root.querySelector('.pm-wd__foot');
		var stale = true;
		var render = function (items) {
			list.textContent = '';
			empty.hidden = items.length > 0;
			if (foot) foot.hidden = items.length === 0;
			items.forEach(function (it) {
				var li = PM.el('li', { class: 'pm-wd__item' });
				var a = PM.el('a', { href: it.url, class: 'pm-wd__img' });
				if (it.img) a.appendChild(PM.el('img', { src: it.img, alt: '', loading: 'lazy', width: '72', height: '72' }));
				li.appendChild(a);
				var mid = PM.el('div', { class: 'pm-wd__mid' });
				mid.appendChild(PM.el('a', { class: 'pm-wd__name', href: it.url }, it.name));
				mid.appendChild(PM.el('b', { class: 'pm-wd__price' }, it.price));
				if (!it.stock) mid.appendChild(PM.el('small', { class: 'pm-wd__oos' }, PM.t('wish_oos')));
				var acts = PM.el('div', { class: 'pm-wd__acts' });
				if (it.ajax) {
					var add = PM.el('button', { type: 'button', class: 'pm-btn pm-btn--sm pm-btn--primary' }, it.qty > 1 ? PM.t('wish_add_qty', { adet: it.qty }) : PM.t('wish_add'));
					add.addEventListener('click', function () {
						add.setAttribute('aria-busy', 'true');
						PM.addItem(it.id, it.qty).then(function () { add.removeAttribute('aria-busy'); PM.emit('pm:added', { product: it.id }); })
							.catch(function (e) { add.removeAttribute('aria-busy'); PM.toast(e && e.code ? PM.plain(e.message) : PM.cfg.i18n.error, 'error'); });
					});
					acts.appendChild(add);
				} else {
					acts.appendChild(PM.el('a', { class: 'pm-btn pm-btn--sm', href: it.url }, it.stock ? PM.t('wish_options') : PM.t('wish_go')));
				}
				var rm = PM.el('button', { type: 'button', class: 'pm-wd__rm', 'aria-label': PM.t('wish_remove') });
				rm.appendChild(PM.icon('trash'));
				rm.addEventListener('click', function () { PM.wish.remove(it.id); });
				acts.appendChild(rm);
				mid.appendChild(acts);
				li.appendChild(mid);
				list.appendChild(li);
			});
		};
		var load = function () {
			var ids = PM.wish ? PM.wish.read() : [];
			if (!ids.length) { render([]); stale = false; return; }
			root.setAttribute('aria-busy', 'true');
			fetch(PM.withParam(PM.withParam(root.getAttribute('data-api'), 'ids', ids.slice(0, 24).join(',')), 'format', 'rows'), { credentials: 'same-origin' })
				.then(function (r) { return r.json(); })
				.then(function (d) { render(d.items || []); stale = false; })
				.catch(function () { /* sessiz */ })
				.then(function () { root.removeAttribute('aria-busy'); });
		};
		document.addEventListener('pm:drawer-open', function (e) { if (e.detail.id === 'wishlist' && stale) load(); });
		document.addEventListener('pm:wish', function () {
			stale = true;
			if (root.classList.contains('is-open')) load();
		});
	};
})();
