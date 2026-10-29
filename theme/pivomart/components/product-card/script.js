/* Ürün kartı: favori düğmesinin durumu (Plan B'de hesap senkronu + sayfa eklenir). */
(function () {
	'use strict';
	var KEY = 'pm_wish';
	var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
	var write = function (ids) { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) { /* özel mod */ } };
	var sync = function (root) {
		var ids = read();
		(root || document).querySelectorAll('[data-pm-wish]').forEach(function (b) {
			b.setAttribute('aria-pressed', ids.indexOf(Number(b.getAttribute('data-pm-wish'))) > -1 ? 'true' : 'false');
		});
		if (window.PM && PM.setCounts) PM.setCounts('wishlist', ids.length);
	};
	window.PM = window.PM || {};
	PM.wish = { read: read, sync: sync };
	PM.c = PM.c || {};
	PM.c['product-card'] = function () { /* durum toplu senkronlanır */ };
	document.addEventListener('click', function (e) {
		var b = e.target.closest && e.target.closest('[data-pm-wish]');
		if (!b) return;
		e.preventDefault();
		var id = Number(b.getAttribute('data-pm-wish'));
		var ids = read();
		var i = ids.indexOf(id);
		if (i > -1) ids.splice(i, 1); else ids.unshift(id);
		write(ids.slice(0, 200));
		sync();
		if (PM.toast) PM.toast(i > -1 ? 'Favorilerden çıkarıldı' : 'Favorilere eklendi');
		if (PM.emit) PM.emit('pm:wish', { id: id, added: i < 0 });
	});
	document.addEventListener('pm:region', function (e) { sync(e.detail && e.detail.root); });
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { sync(); }); else sync();
})();

/* Favoriler sayfası + hızlı bakış penceresi. Sunucu HTML'i yalnız kendi kaçışlı kart şablonlarımızdan gelir;
   hızlı bakış verisi JSON'dur ve textContent ile basılır. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['wishlist-page'] = function (box) {
		var ids = PM.wish ? PM.wish.read() : [];
		var empty = box.querySelector('.pm-wishpage__empty');
		var list = box.querySelector('ul.products');
		if (!ids.length) { empty.hidden = false; return; }
		fetch(PM.withParam(box.getAttribute('data-url'), 'ids', ids.slice(0, 24).join(',')) + '&list=wishlist', { credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (d) {
				if (!d || !d.html) { empty.hidden = false; return; }
				var doc = new DOMParser().parseFromString('<ul>' + d.html + '</ul>', 'text/html');
				[].slice.call(doc.body.firstChild.children).forEach(function (li) { list.appendChild(document.importNode(li, true)); });
				PM.scan(box);
				PM.emit('pm:region', { root: box });
			}).catch(function () { empty.hidden = false; });
	};
	document.addEventListener('pm:wish', function (e) {
		var box = document.querySelector('.pm-wishpage');
		if (!box || e.detail.added) return;
		var li = box.querySelector('[data-pm-wish="' + e.detail.id + '"]');
		if (li && li.closest('li.pm-card')) li.closest('li.pm-card').remove();
		if (!box.querySelector('li.pm-card')) box.querySelector('.pm-wishpage__empty').hidden = false;
	});

	var dlg = null;
	var open = function (id) {
		if (!dlg) {
			dlg = PM.el('dialog', { class: 'pm-qv', 'aria-label': 'Hızlı bakış' });
			document.body.appendChild(dlg);
			dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
		}
		dlg.textContent = '';
		dlg.appendChild(PM.el('p', { class: 'pm-qv__loading' }, PM.cfg.i18n.loading));
		if (!dlg.open) dlg.showModal();
		fetch(PM.cfg.home.replace(/\/$/, '') + '/wp-json/pivomart/v1/quick-view/' + Number(id), { credentials: 'same-origin' })
			.then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
			.then(function (p) {
				dlg.textContent = '';
				var x = PM.el('button', { type: 'button', class: 'pm-icon-btn pm-qv__x', 'aria-label': 'Kapat' }); x.appendChild(PM.icon('x'));
				x.addEventListener('click', function () { dlg.close(); });
				dlg.appendChild(x);
				var media = PM.el('div', { class: 'pm-qv__media' });
				media.appendChild(PM.el('img', { src: p.img, alt: p.name }));
				var info = PM.el('div', { class: 'pm-qv__info' });
				if (p.brand) info.appendChild(PM.el('span', { class: 'pm-card__brand' }, p.brand));
				info.appendChild(PM.el('h2', { class: 'pm-qv__t' }, p.name));
				if (p.badges && p.badges.length) {
					var bs = PM.el('div', { class: 'pm-qv__badges' });
					p.badges.forEach(function (b) { bs.appendChild(PM.el('span', { class: 'pm-badge pm-badge--' + String(b.type).replace(/[^a-z_]/g, '') }, b.label)); });
					info.appendChild(bs);
				}
				info.appendChild(PM.el('p', { class: 'pm-qv__price price' }, p.price));
				if (p.excerpt) info.appendChild(PM.el('p', { class: 'pm-qv__ex' }, p.excerpt));
				if (p.sku) info.appendChild(PM.el('p', { class: 'pm-qv__sku' }, 'Ürün kodu: ' + p.sku));
				var acts = PM.el('div', { class: 'pm-qv__acts' });
				if (p.ajax) {
					var add = PM.el('a', { href: p.url, class: 'pm-btn pm-btn--primary add_to_cart_button ajax_add_to_cart', 'data-product_id': String(p.id), 'data-quantity': '1' }, 'Sepete ekle');
					acts.appendChild(add);
				}
				acts.appendChild(PM.el('a', { href: p.url, class: 'pm-btn' }, p.ajax ? 'Ürün detayı' : (p.in_stock ? 'Seçenekleri gör' : 'Ürünü incele')));
				info.appendChild(acts);
				dlg.appendChild(media);
				dlg.appendChild(info);
			}).catch(function () { dlg.close(); location.href = '?p=' + Number(id); });
	};
	document.addEventListener('click', function (e) {
		var b = e.target.closest && e.target.closest('[data-pm-qv]');
		if (!b) return;
		e.preventDefault();
		open(b.getAttribute('data-pm-qv'));
	});
	document.addEventListener('pm:added', function () { if (dlg && dlg.open) dlg.close(); });
})();
