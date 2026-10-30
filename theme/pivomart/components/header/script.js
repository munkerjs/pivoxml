/* Header: "Tüm Kategoriler" mega menüsü — 2. ve 3. seviyeler statik JSON'dan, ilk açılışta yüklenir. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c.header = function (el) {
		var mega = el.querySelector('.pm-mega');
		if (!mega) return;
		var btn = mega.querySelector('.pm-mega__btn');
		var panel = mega.querySelector('.pm-mega__panel');
		var pane = mega.querySelector('.pm-mega__pane');
		var links = mega.querySelectorAll('.pm-mega__l1 a');
		var data = null, loading = null, closeT = null;
		var load = function () {
			if (data || loading) return loading || Promise.resolve(data);
			var url = mega.getAttribute('data-pm-menu');
			if (!url) return Promise.resolve(null);
			loading = fetch(url).then(function (r) { return r.json(); }).then(function (d) { data = d; return d; }).catch(function () { return null; });
			return loading;
		};
		var show = function (i) {
			links.forEach(function (a) { a.classList.toggle('is-active', a.getAttribute('data-i') === String(i)); });
			var node = data && data[i];
			pane.textContent = '';
			if (!node) return;
			var allT = PM.t('hdr_mega_all', { kategori: node.t });
			if (allT) pane.appendChild(PM.el('a', { class: 'pm-mega__all', href: node.u }, allT));
			(node.c || []).forEach(function (g) {
				var grp = PM.el('div', { class: 'pm-mega__grp' });
				grp.appendChild(PM.el('a', { href: g.u }, g.t));
				if (g.c && g.c.length) {
					var ul = PM.el('ul');
					g.c.slice(0, 12).forEach(function (s) { var li = PM.el('li'); li.appendChild(PM.el('a', { href: s.u }, s.t)); ul.appendChild(li); });
					grp.appendChild(ul);
				}
				pane.appendChild(grp);
			});
		};
		var open = function () {
			clearTimeout(closeT);
			if (!panel.hidden) return;
			panel.hidden = false;
			mega.classList.add('is-open');
			btn.setAttribute('aria-expanded', 'true');
			load().then(function () { show(0); });
		};
		var close = function () {
			panel.hidden = true;
			mega.classList.remove('is-open');
			btn.setAttribute('aria-expanded', 'false');
		};
		btn.addEventListener('click', function () { if (panel.hidden) open(); else close(); });
		btn.addEventListener('mouseenter', function () { load(); });
		mega.addEventListener('mouseleave', function () { closeT = setTimeout(close, 250); });
		mega.addEventListener('mouseenter', function () { clearTimeout(closeT); });
		links.forEach(function (a) {
			var i = a.getAttribute('data-i');
			a.addEventListener('mouseenter', function () { if (data) show(i); });
			a.addEventListener('focus', function () { if (data) show(i); });
		});
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { close(); btn.focus(); } });
		document.addEventListener('click', function (e) { if (!panel.hidden && !mega.contains(e.target)) close(); });
	};
})();
