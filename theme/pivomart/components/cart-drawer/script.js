/* Sepet çekmecesi: pm:cart verisinden kurulur; adet/sil sayfa yenilenmeden. Tüm metinler textContent ile. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['cart-drawer'] = function (root) {
		var list = root.querySelector('.pm-cd__items');
		var empty = root.querySelector('.pm-cd__empty');
		var foot = root.querySelector('.pm-cd__foot');
		var fs = root.querySelector('.pm-cd__fs');
		var sug = root.querySelector('.pm-cd__sug');
		var ship = root.querySelector('.pm-cd__ship');
		var btn = function (cls, icon, label) { var b = PM.el('button', { type: 'button', class: cls, 'aria-label': label }); b.appendChild(PM.icon(icon)); return b; };
		// WooCommerce Store API: cart/update-item, cart/remove-item.
		var mutate = function (ep, data, li) {
			if (li) li.setAttribute('aria-busy', 'true');
			PM.store('cart/' + ep, 'POST', data).then(PM.setCart).catch(function (e) {
				PM.toast(e && e.code ? PM.plain(e.message) : PM.cfg.i18n.error, 'error');
				if (li) li.removeAttribute('aria-busy');
			});
		};
		// Sepeti boşalt: Store API DELETE cart/items (tüm satırlar), ardından sepet yeniden okunur.
		var clear = root.querySelector('.pm-cd__clear');
		if (clear) clear.addEventListener('pm:confirmed', function () {
			foot.setAttribute('aria-busy', 'true');
			PM.store('cart/items', 'DELETE').then(function () { return PM.store('cart'); }).then(function (c) {
				PM.setCart(c); PM.toast(PM.t('cart_emptied'));
			}).catch(function (e) {
				PM.toast(e && e.code ? PM.plain(e.message) : PM.cfg.i18n.error, 'error');
			}).then(function () { foot.removeAttribute('aria-busy'); });
		});
		var render = function (d) {
			list.textContent = '';
			var has = d && d.count > 0;
			empty.hidden = has;
			foot.hidden = !has;
			if (!has) { fs.hidden = true; sug.hidden = true; return; }
			(d.items || []).forEach(function (it) {
				var li = PM.el('li', { class: 'pm-cd__item' });
				var a = PM.el('a', { href: it.url || '#' });
				if (it.img) a.appendChild(PM.el('img', { src: it.img, alt: '', loading: 'lazy', width: '72', height: '72' }));
				li.appendChild(a);
				var mid = PM.el('div');
				mid.appendChild(PM.el('a', { class: 'pm-cd__name', href: it.url || '#' }, it.name));
				if (it.meta) mid.appendChild(PM.el('div', { class: 'pm-cd__meta' }, it.meta));
				var q = PM.el('div', { class: 'pm-cd__qty' });
				var minus = btn('', 'minus', PM.t('drawer_qty_minus')), plus = btn('', 'plus', PM.t('drawer_qty_plus'));
				// Store API adet kuralları: en az, en çok, katları (ör. 12'li paket).
				var lim = it.lim || {};
				var step = Math.max(1, lim.multiple_of || 1);
				var min = Math.max(1, lim.minimum || it.min || 1, step);
				var max = lim.maximum || (it.max > 0 ? it.max : 0);
				minus.addEventListener('click', function () { mutate(it.qty - step < min ? 'remove-item' : 'update-item', { key: it.key, quantity: it.qty - step }, li); });
				plus.addEventListener('click', function () { mutate('update-item', { key: it.key, quantity: it.qty + step }, li); });
				if (it.qty - step < min) minus.setAttribute('aria-label', PM.t('drawer_remove'));
				if (lim.editable === false) { minus.disabled = true; plus.disabled = true; }
				if (max > 0 && it.qty + step > max) plus.disabled = true;
				q.appendChild(minus); q.appendChild(PM.el('span', null, String(it.qty))); q.appendChild(plus);
				mid.appendChild(q);
				li.appendChild(mid);
				var right = PM.el('div');
				right.appendChild(PM.el('div', { class: 'pm-cd__price' }, it.total));
				var rm = btn('pm-cd__rm', 'trash', PM.t('drawer_remove'));
				rm.addEventListener('click', function () { mutate('remove-item', { key: it.key }, li); });
				right.appendChild(rm);
				li.appendChild(right);
				list.appendChild(li);
			});
			root.querySelector('.pm-cd__sub').textContent = d.subtotal || '';
			var p = d.progress;
			if (p) {
				fs.hidden = false;
				fs.classList.toggle('is-free', p.state === 'free');
				fs.querySelector('.pm-cd__fs-t').textContent = p.state === 'free' ? PM.t('drawer_free_done') : PM.t('drawer_free_left', { kalan: p.remaining_text });
				fs.querySelector('i').style.width = p.percent + '%';
				if (ship) ship.textContent = p.state === 'free' ? PM.t('drawer_ship_free') : ship.getAttribute('data-default');
			} else { fs.hidden = true; }
			var s = d.suggest || [];
			sug.hidden = !s.length;
			var sl = sug.querySelector('.pm-cd__sug-l');
			sl.textContent = '';
			sug.querySelector('.pm-cd__sug-t').textContent = p && p.state === 'progress' ? PM.t('drawer_sug_free') : PM.t('drawer_sug_title');
			s.forEach(function (it) {
				var li = PM.el('li');
				var a = PM.el('a', { href: it.url });
				if (it.img) a.appendChild(PM.el('img', { src: it.img, alt: '', loading: 'lazy', width: '52', height: '52' }));
				li.appendChild(a);
				var mid = PM.el('div');
				var n = Math.max(1, parseInt(it.qty, 10) || 1);
				// En az / paket adetli ürün: adın sonunda "12 Adet", fiyatın yanında "/ Birim Fiyat", altta toplam (KDV dahil).
				var nm = PM.el('a', { class: 'pm-cd__sug-n', href: it.url }, it.name);
				if (n > 1 && PM.t('drawer_sug_pack', { adet: n })) { nm.appendChild(document.createTextNode(' ')); nm.appendChild(PM.el('span', { class: 'pm-cd__sug-pack' }, PM.t('drawer_sug_pack', { adet: n }))); }
				mid.appendChild(nm);
				var pr = PM.el('b', null, it.price), vat = PM.t('drawer_sug_vat');
				if (n > 1 && PM.t('drawer_sug_unit')) pr.appendChild(PM.el('small', { class: 'pm-cd__sug-unit' }, ' ' + PM.t('drawer_sug_unit')));
				else if (vat) pr.appendChild(PM.el('small', { class: 'pm-cd__sug-unit' }, ' ' + vat)); // Tek adetli: fiyatın yanında.
				mid.appendChild(pr);
				if (n > 1 && vat) mid.appendChild(PM.el('small', { class: 'pm-cd__sug-q' }, vat)); // Paketli: birim fiyatın altında.
				li.appendChild(mid);
				if (it.ajax) {
					var add = btn('pm-cd__sug-add add_to_cart_button ajax_add_to_cart', 'plus', n > 1 ? PM.t('drawer_sug_add_n', { adet: n }) : PM.t('drawer_sug_add'));
					add.setAttribute('data-product_id', String(it.id));
					add.setAttribute('data-quantity', String(n)); // En az / paket adedi (PivoXML kuralı); 1 gönderilirse Woo reddeder.
					li.appendChild(add);
				} else {
					var go = PM.el('a', { class: 'pm-cd__sug-add', href: it.url, 'aria-label': PM.t('drawer_sug_go') }); go.appendChild(PM.icon('arrow-right')); li.appendChild(go);
				}
				sl.appendChild(li);
			});
		};
		document.addEventListener('pm:cart', function (e) { render(e.detail && e.detail.data); });
		document.addEventListener('pm:drawer-open', function (e) { if (e.detail.id === 'cart' && !PM.cart.data && PM.cookie('woocommerce_items_in_cart')) PM.refreshCart(true); });
		render(PM.cart && PM.cart.data);
	};
})();

/* Geri dönen ziyaretçi: oturumun ilk sayfasında sepette ürün varsa "Sepetinde N ürün seni bekliyor" hatırlatması (spec 5B). */
(function () {
	'use strict';
	var first = true;
	try { first = !sessionStorage.getItem('pm_visit'); sessionStorage.setItem('pm_visit', '1'); } catch (e) { first = false; }
	if (!first) return;
	var shown = false;
	document.addEventListener('pm:cart', function (e) {
		var d = e.detail && e.detail.data;
		if (shown || !d || !d.count || document.body.classList.contains('woocommerce-cart') || document.body.classList.contains('woocommerce-checkout')) return;
		shown = true;
		var box = PM.el('div', { class: 'pm-remind', role: 'status' });
		box.appendChild(PM.icon('shopping-bag'));
		box.appendChild(PM.el('span', null, PM.t('drawer_remind', { adet: d.count })));
		var go = PM.el('button', { type: 'button', class: 'pm-btn pm-btn--sm pm-btn--primary' }, PM.t('drawer_remind_btn'));
		go.addEventListener('click', function () { box.remove(); PM.open('cart'); });
		var x = PM.el('button', { type: 'button', class: 'pm-remind__x', 'aria-label': PM.t('drawer_close') }); x.appendChild(PM.icon('x'));
		x.addEventListener('click', function () { box.remove(); });
		box.appendChild(go); box.appendChild(x);
		document.body.appendChild(box);
		setTimeout(function () { box.remove(); }, 12000);
	});
})();
