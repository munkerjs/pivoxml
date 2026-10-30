/* Ürün karşılaştırma: düğmeler [data-pm-cmp], liste localStorage'da (pm_cmp), sağdan açılan liste ve tablo sayfası. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	var KEY = 'pm_cmp';
	var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || '[]').map(Number).filter(Boolean); } catch (e) { return []; } };
	var write = function (ids) { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) { /* özel mod */ } };
	var sync = function (root) {
		var ids = read();
		(root || document).querySelectorAll('[data-pm-cmp]').forEach(function (b) {
			b.setAttribute('aria-pressed', ids.indexOf(Number(b.getAttribute('data-pm-cmp'))) > -1 ? 'true' : 'false');
		});
		if (PM.setCounts) PM.setCounts('compare', ids.length);
	};
	var pageUrl = function (base, ids) { return PM.withParam ? PM.withParam(base, 'ids', ids.join(',')) : base + (base.indexOf('?') > -1 ? '&' : '?') + 'ids=' + ids.join(','); };
	PM.cmp = {
		read: read,
		remove: function (id) { write(read().filter(function (x) { return x !== Number(id); })); sync(); if (PM.emit) PM.emit('pm:cmp', { id: Number(id), added: false }); },
		clear: function () { write([]); sync(); if (PM.emit) PM.emit('pm:cmp', { clear: true }); }
	};

	PM.c.compare = function (root) {
		var list = root.querySelector('.pm-wd__list'), empty = root.querySelector('.pm-wd__empty'), foot = root.querySelector('.pm-cmpd__foot');
		var go = root.querySelector('[data-pm-cmp-go]'), max = Number(root.getAttribute('data-max')) || 4, page = root.getAttribute('data-page');
		var stale = true;
		var render = function (items) {
			list.textContent = '';
			empty.hidden = items.length > 0;
			foot.hidden = items.length === 0;
			if (go) go.href = pageUrl(page, items.map(function (i) { return i.id; }));
			items.forEach(function (it) {
				var li = PM.el('li', { class: 'pm-wd__item' });
				var a = PM.el('a', { href: it.url, class: 'pm-wd__img' });
				if (it.img) a.appendChild(PM.el('img', { src: it.img, alt: '', loading: 'lazy', width: '72', height: '72' }));
				li.appendChild(a);
				var mid = PM.el('div', { class: 'pm-wd__mid' });
				mid.appendChild(PM.el('a', { class: 'pm-wd__name', href: it.url }, it.name));
				if (it.price) mid.appendChild(PM.el('b', { class: 'pm-wd__price' }, it.price));
				var rm = PM.el('button', { type: 'button', class: 'pm-wd__rm', 'aria-label': PM.t('cmp_remove') });
				rm.appendChild(PM.icon('trash'));
				rm.addEventListener('click', function () { PM.cmp.remove(it.id); });
				var acts = PM.el('div', { class: 'pm-wd__acts' });
				acts.appendChild(rm);
				mid.appendChild(acts);
				li.appendChild(mid);
				list.appendChild(li);
			});
		};
		var load = function () {
			var ids = read();
			if (!ids.length) { render([]); stale = false; return; }
			root.setAttribute('aria-busy', 'true');
			fetch(PM.withParam(PM.withParam(root.getAttribute('data-api'), 'ids', ids.slice(0, max).join(',')), 'format', 'rows'), { credentials: 'same-origin' })
				.then(function (r) { return r.json(); })
				.then(function (d) { render(d.items || []); stale = false; })
				.catch(function () { /* sessiz */ })
				.then(function () { root.removeAttribute('aria-busy'); });
		};
		document.addEventListener('pm:drawer-open', function (e) { if (e.detail.id === 'compare' && stale) load(); });
		document.addEventListener('pm:cmp', function () { stale = true; if (root.classList.contains('is-open')) load(); });
		root.querySelector('[data-pm-cmp-clear]').addEventListener('click', function () { PM.cmp.clear(); });

		document.addEventListener('click', function (e) {
			var b = e.target.closest && e.target.closest('[data-pm-cmp]');
			if (!b) return;
			e.preventDefault();
			var id = Number(b.getAttribute('data-pm-cmp')), ids = read(), i = ids.indexOf(id);
			if (i > -1) { ids.splice(i, 1); }
			else {
				if (ids.length >= max) { if (PM.toast) PM.toast(PM.t('cmp_full', { adet: max }), 'error'); PM.open('compare'); return; }
				ids.push(id);
			}
			write(ids);
			sync();
			if (PM.emit) PM.emit('pm:cmp', { id: id, added: i < 0 });
			if (i < 0) PM.open('compare'); else if (PM.toast) PM.toast(PM.t('cmp_removed'));
		});
		document.addEventListener('pm:region', function (e) { sync(e.detail && e.detail.root); });
		sync();
	};

	// Tablo sayfası: adreste kimlik yoksa listedekilerle aç; "yalnız farkları göster", sütun çıkar.
	var tbl = document.querySelector('[data-pm-cmp-page]');
	if (tbl) {
		var hasIds = /[?&]ids=\d/.test(location.search), ids = read();
		if (!hasIds && ids.length) { location.replace(pageUrl(location.pathname, ids)); return; }
		var diff = document.querySelector('[data-pm-cmp-diff]');
		if (diff) diff.addEventListener('change', function () {
			tbl.querySelectorAll('tbody tr[data-same="1"]').forEach(function (r) { r.hidden = diff.checked; });
		});
		tbl.addEventListener('click', function (e) {
			var x = e.target.closest('[data-pm-cmp-x]');
			if (!x) return;
			var id = Number(x.getAttribute('data-pm-cmp-x'));
			PM.cmp.remove(id);
			location.replace(pageUrl(location.pathname, read()));
		});
	}
})();
