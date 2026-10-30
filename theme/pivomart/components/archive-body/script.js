/* Arşiv: sayfa yenilenmeden filtre/sıralama/sayfalama (aynı URL + pm_partial=1, bölgeler değiştirilir),
   daha fazla yükle, marka arama. JS yoksa her şey normal bağlantı olarak çalışır. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['archive-body'] = function (root) {
		var regions = function (doc) { return doc.querySelectorAll('[data-pm-region]'); };
		var busy = function (on) { regions(document).forEach(function (r) { if (r.getAttribute('data-pm-region') !== 'head') r.setAttribute('aria-busy', on ? 'true' : 'false'); }); };
		var applyView = function () { /* Ürünler her zaman ızgara (görünüm seçici kaldırıldı). */ };
		var swap = function (doc) {
			regions(doc).forEach(function (fresh) {
				var cur = document.querySelector('[data-pm-region="' + fresh.getAttribute('data-pm-region') + '"]');
				if (cur) cur.replaceWith(fresh);
			});
			var t = doc.querySelector('title');
			if (t) document.title = t.textContent;
			applyView();
			PM.scan(root);
			PM.emit('pm:region', { root: root });
		};
		var nav = function (url, push) {
			busy(true);
			return PM.fetchDoc(PM.withParam(url, 'pm_partial', '1')).then(function (doc) {
				swap(doc);
				if (push) history.pushState({ pm: 1 }, '', url);
				if (PM.close) PM.close();
				var top = root.querySelector('.pm-archive__main');
				if (top && top.getBoundingClientRect().top < 0) window.scrollTo({ top: top.getBoundingClientRect().top + window.scrollY - 140, behavior: 'smooth' });
			}).catch(function () { location.href = url; }).then(function () { busy(false); });
		};
		var isNav = function (a) {
			if (!a || a.target === '_blank' || a.hasAttribute('data-pm-more')) return false;
			if (!a.closest('[data-pm-region="filters"], [data-pm-region="toolbar"], [data-pm-region="pagination"]')) return false;
			if (a.closest('[data-pm-region="filters"]') && !a.hasAttribute('rel')) return false; // alt kategori bağlantıları tam sayfa
			return a.origin === location.origin;
		};
		root.addEventListener('click', function (e) {
			var a = e.target.closest('a');
			if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
			if (a.hasAttribute('data-pm-more')) { e.preventDefault(); more(a); return; }
			if (isNav(a)) { e.preventDefault(); nav(a.href, true); }
		});
		root.addEventListener('change', function (e) {
			var s = e.target;
			if (s.matches('.woocommerce-ordering select')) { e.preventDefault(); nav(PM.withParam(location.href, 'orderby', s.value), true); }
			if (s.matches('[data-pm-nav-select]')) { nav(PM.withParam(location.href, s.getAttribute('data-pm-nav-select'), s.value), true); }
		});
		root.addEventListener('submit', function (e) {
			var f = e.target;
			if (f.matches('.woocommerce-ordering')) { e.preventDefault(); return; }
			if (!f.matches('[data-pm-nav-form]')) return;
			e.preventDefault();
			var u = new URL(f.action, location.href);
			new FormData(f).forEach(function (v, k) { if (String(v) !== '') u.searchParams.set(k, v); else u.searchParams.delete(k); });
			u.searchParams.delete('paged');
			nav(u.toString(), true);
		});
		root.addEventListener('input', function (e) {
			if (!e.target.matches('[data-pm-find]')) return;
			var q = e.target.value.toLocaleLowerCase('tr');
			var list = e.target.parentNode.querySelector('[data-pm-findable]');
			if (list) list.querySelectorAll('li').forEach(function (li) { li.hidden = q && li.textContent.toLocaleLowerCase('tr').indexOf(q) < 0; });
		});
		var more = function (a) {
			a.setAttribute('aria-busy', 'true');
			var url = a.href;
			PM.fetchDoc(PM.withParam(url, 'pm_partial', '1')).then(function (doc) {
				var list = root.querySelector('[data-pm-region="products"] ul.products');
				var items = doc.querySelectorAll('[data-pm-region="products"] ul.products > li');
				items.forEach(function (li) { list.appendChild(document.importNode(li, true)); });
				var pager = doc.querySelector('[data-pm-region="pagination"]');
				var cur = root.querySelector('[data-pm-region="pagination"]');
				if (pager && cur) cur.replaceWith(pager);
				history.replaceState({ pm: 1 }, '', url);
				applyView();
				PM.scan(root);
				PM.emit('pm:region', { root: root });
			}).catch(function () { location.href = url; });
		};
		window.addEventListener('popstate', function () { nav(location.href, false); });
		applyView();
	};
})();

/* Uzun marka listesi: ilk 10 + "Tümünü göster"; aramaya başlanınca tamamı açılır. */
document.addEventListener('click', function (e) {
	var b = e.target.closest && e.target.closest('[data-pm-uncap]');
	if (!b) return;
	var l = b.parentNode.querySelector('.pm-flist.is-capped');
	if (l) l.classList.remove('is-capped');
	b.remove();
});
document.addEventListener('input', function (e) {
	if (!e.target.matches || !e.target.matches('[data-pm-find]')) return;
	var box = e.target.closest('details') || e.target.parentNode;
	var l = box.querySelector('.pm-flist.is-capped');
	if (l) l.classList.remove('is-capped');
	var b = box.querySelector('[data-pm-uncap]');
	if (b) b.remove();
});
