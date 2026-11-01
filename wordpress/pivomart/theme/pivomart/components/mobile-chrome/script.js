/* Mobil menü: kategoriler JSON'dan katman katman (geri düğmeli). */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['mobile-chrome'] = function () {
		var drawer = document.getElementById('pm-drawer-menu');
		if (!drawer) return;
		var stack = drawer.querySelector('.pm-mmenu__stack');
		var data = null, path = [];
		var tabs = drawer.querySelectorAll('[data-tab]');
		tabs.forEach(function (t) {
			t.addEventListener('click', function () {
				tabs.forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
				drawer.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== t.getAttribute('data-tab'); });
			});
		});
		var render = function () {
			var nodes = data, parent = null;
			path.forEach(function (i) { parent = nodes[i]; nodes = parent.c || []; });
			stack.textContent = '';
			if (parent) {
				var back = PM.el('button', { type: 'button', class: 'pm-mmenu__back' });
				back.appendChild(PM.icon('chevron-left'));
				back.appendChild(PM.el('span', null, parent.t));
				back.addEventListener('click', function () { path.pop(); render(); });
				stack.appendChild(back);
			}
			var ul = PM.el('ul', { class: 'pm-mmenu__list' });
			var allT = PM.t('mob_all');
			if (parent && allT) { var li0 = PM.el('li'); li0.appendChild(PM.el('a', { href: parent.u, class: 'pm-mmenu__all' }, allT)); ul.appendChild(li0); }
			nodes.forEach(function (n, i) {
				var li = PM.el('li');
				if (n.c && n.c.length) {
					var b = PM.el('button', { type: 'button', class: 'pm-mmenu__row' });
					b.appendChild(PM.el('span', null, n.t));
					b.appendChild(PM.icon('chevron-right'));
					b.addEventListener('click', function () { path.push(i); render(); drawer.querySelector('.pm-drawer__body').scrollTop = 0; });
					li.appendChild(b);
				} else {
					li.appendChild(PM.el('a', { href: n.u }, n.t));
				}
				ul.appendChild(li);
			});
			stack.appendChild(ul);
		};
		var load = function () {
			if (data) return;
			var url = drawer.getAttribute('data-pm-menu');
			if (!url) { stack.textContent = ''; return; }
			fetch(url).then(function (r) { return r.json(); }).then(function (d) { data = d; render(); }).catch(function () { stack.textContent = ''; });
		};
		document.addEventListener('pm:drawer-open', function (e) { if (e.detail.id === 'menu') load(); });
	};
})();
