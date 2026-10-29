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
		var mutate = function (ep, data, li) {
			if (li) li.setAttribute('aria-busy', 'true');
			PM.post(PM.wcAjax(ep), data).then(function (d) {
				if (d.errors && d.errors.length) PM.toast(d.errors[0], 'error');
				PM.cart = { count: d.count || 0, data: d };
				PM.setCounts('cart', PM.cart.count);
				try { if (d.hash) sessionStorage.setItem('pm_cart_' + d.hash, JSON.stringify(d)); } catch (e) { /* yok */ }
				PM.emit('pm:cart', PM.cart);
			}).catch(function () { PM.toast(PM.cfg.i18n.error, 'error'); if (li) li.removeAttribute('aria-busy'); });
		};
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
				var minus = btn('', 'minus', 'Azalt'), plus = btn('', 'plus', 'Artır');
				minus.addEventListener('click', function () { mutate(it.qty - 1 <= 0 ? 'pm_cart_remove' : 'pm_cart_qty', { key: it.key, qty: it.qty - 1 }, li); });
				plus.addEventListener('click', function () { mutate('pm_cart_qty', { key: it.key, qty: it.qty + 1 }, li); });
				if (it.max > 0 && it.qty >= it.max) plus.disabled = true;
				q.appendChild(minus); q.appendChild(PM.el('span', null, String(it.qty))); q.appendChild(plus);
				mid.appendChild(q);
				li.appendChild(mid);
				var right = PM.el('div');
				right.appendChild(PM.el('div', { class: 'pm-cd__price' }, it.total));
				var rm = btn('pm-cd__rm', 'trash', 'Sepetten çıkar');
				rm.addEventListener('click', function () { mutate('pm_cart_remove', { key: it.key }, li); });
				right.appendChild(rm);
				li.appendChild(right);
				list.appendChild(li);
			});
			root.querySelector('.pm-cd__sub').textContent = d.subtotal || '';
			var p = d.progress;
			if (p) {
				fs.hidden = false;
				fs.classList.toggle('is-free', p.state === 'free');
				fs.querySelector('.pm-cd__fs-t').textContent = p.state === 'free' ? 'Tebrikler, kargonuz bedava!' : p.remaining_text + ' daha ekleyin, kargo bedava';
				fs.querySelector('i').style.width = p.percent + '%';
				if (ship) ship.textContent = p.state === 'free' ? 'Kargo: Bedava' : ship.getAttribute('data-default');
			} else { fs.hidden = true; }
			var s = d.suggest || [];
			sug.hidden = !s.length;
			var sl = sug.querySelector('.pm-cd__sug-l');
			sl.textContent = '';
			sug.querySelector('.pm-cd__sug-t').textContent = p && p.state === 'progress' ? 'Ücretsiz kargoyu tamamla' : 'Bununla birlikte alınanlar';
			s.forEach(function (it) {
				var li = PM.el('li');
				var a = PM.el('a', { href: it.url });
				if (it.img) a.appendChild(PM.el('img', { src: it.img, alt: '', loading: 'lazy', width: '52', height: '52' }));
				li.appendChild(a);
				var mid = PM.el('div');
				mid.appendChild(PM.el('a', { class: 'pm-cd__sug-n', href: it.url }, it.name));
				mid.appendChild(PM.el('b', null, it.price));
				li.appendChild(mid);
				if (it.ajax) {
					var add = btn('pm-cd__sug-add add_to_cart_button ajax_add_to_cart', 'plus', 'Sepete ekle');
					add.setAttribute('data-product_id', String(it.id));
					add.setAttribute('data-quantity', '1');
					li.appendChild(add);
				} else {
					var go = PM.el('a', { class: 'pm-cd__sug-add', href: it.url, 'aria-label': 'Ürüne git' }); go.appendChild(PM.icon('arrow-right')); li.appendChild(go);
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
		box.appendChild(PM.el('span', null, 'Sepetinde ' + d.count + ' ürün seni bekliyor'));
		var go = PM.el('button', { type: 'button', class: 'pm-btn pm-btn--sm pm-btn--primary' }, 'Sepeti gör');
		go.addEventListener('click', function () { box.remove(); PM.open('cart'); });
		var x = PM.el('button', { type: 'button', class: 'pm-remind__x', 'aria-label': 'Kapat' }); x.appendChild(PM.icon('x'));
		x.addEventListener('click', function () { box.remove(); });
		box.appendChild(go); box.appendChild(x);
		document.body.appendChild(box);
		setTimeout(function () { box.remove(); }, 12000);
	});
})();
