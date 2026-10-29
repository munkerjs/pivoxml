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
