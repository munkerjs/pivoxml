/* Ürün kartı: favori durumu base.js'deki PM.wish ile toplu senkronlanır. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['product-card'] = function () { /* adet kutusu olay delegasyonuyla çalışır (base.js + aşağısı) */ };
	// Kart adet kutusu: seçilen adet (ürünün artış adımına yuvarlanmış) "Sepete ekle" düğmesine yazılır.
	document.addEventListener('change', function (e) {
		var input = e.target.closest && e.target.closest('.pm-card__qty .qty');
		if (!input) return;
		var step = Number(input.step) || 1, min = Number(input.min) || 1;
		var v = Math.max(min, Math.round((Number(input.value) || min) / step) * step);
		if (String(v) !== input.value) input.value = String(v);
		var btn = input.closest('.pm-card').querySelector('.ajax_add_to_cart');
		if (btn) btn.setAttribute('data-quantity', String(v));
	});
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
			dlg = PM.el('dialog', { class: 'pm-qv', 'aria-label': PM.t('card_qv_title') });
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
				var x = PM.el('button', { type: 'button', class: 'pm-icon-btn pm-qv__x', 'aria-label': PM.t('card_qv_close') }); x.appendChild(PM.icon('x'));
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
				if (p.sku && PM.t('card_qv_sku')) info.appendChild(PM.el('p', { class: 'pm-qv__sku' }, PM.t('card_qv_sku', { kod: p.sku })));
				var acts = PM.el('div', { class: 'pm-qv__acts' });
				if (p.ajax) {
					var add = PM.el('a', { href: p.url, class: 'pm-btn pm-btn--primary add_to_cart_button ajax_add_to_cart', 'data-product_id': String(p.id), 'data-quantity': '1' }, PM.t('card_qv_add'));
					acts.appendChild(add);
				}
				acts.appendChild(PM.el('a', { href: p.url, class: 'pm-btn' }, PM.t(p.ajax ? 'card_qv_detail' : (p.in_stock ? 'card_qv_options' : 'card_qv_view'))));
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

/* Son gezilen ürünler (ürün sayfası + Hesabım panosu): tarayıcıdaki liste → kartlar. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	/* Son gezilenler */
	var RV = 'pm_recent';
	PM.c.recent = function (sec) {
		var curId = Number(sec.getAttribute('data-current'));
		var ids = [];
		try { ids = JSON.parse(localStorage.getItem(RV) || '[]'); } catch (e) { ids = []; }
		var show = ids.filter(function (i) { return i !== curId; }).slice(0, 10);
		if (curId > 0) { try { localStorage.setItem(RV, JSON.stringify([curId].concat(ids.filter(function (i) { return i !== curId; })).slice(0, 20))); } catch (e) { /* yok */ } }
		if (!show.length) return;
		fetch(PM.withParam(sec.getAttribute('data-url'), 'ids', show.join(',')) + '&list=recent', { credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (d) {
				if (!d || !d.html) return;
				// Sunucu, kendi kaçışlı kart şablonlarımızdan HTML üretir (bkz. inc/rest.php).
				var doc = new DOMParser().parseFromString('<ul>' + d.html + '</ul>', 'text/html');
				var track = sec.querySelector('.pm-rail__track');
				[].slice.call(doc.body.firstChild.children).forEach(function (li) { track.appendChild(document.importNode(li, true)); });
				sec.hidden = false;
				PM.scan(sec);
				PM.emit('pm:region', { root: sec });
			}).catch(function () { /* sessiz */ });
	};

})();
