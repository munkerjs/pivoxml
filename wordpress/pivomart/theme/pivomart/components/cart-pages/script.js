/* Sepet sayfası: −/+ adet düğmeleri; adet değişince sepet kendiliğinden güncellenir (Woo'nun 'Sepeti güncelle'
   işleyicisi). Woo sepeti AJAX ile yeniden çizdiğinde (updated_wc_div) düğmeler yeniden kurulur. */
(function () {
	'use strict';
	var t;
	var enhance = function () { if (window.PM && PM.stepper) PM.stepper(document.querySelector('.woocommerce-cart-form') || document.createElement('div')); };
	document.addEventListener('change', function (e) {
		if (!e.target.matches('.woocommerce-cart-form .qty')) return;
		clearTimeout(t);
		t = setTimeout(function () { var b = document.querySelector('.woocommerce-cart-form [name="update_cart"]'); if (b) { b.disabled = false; b.click(); } }, 600);
	});
	/* Telefonda alt çubuk: sepet toplamı + Ödemeye geç. Özet kutusu ekrandayken gizlenir. */
	var bar = null, io = null;
	var syncBar = function () {
		var btn = document.querySelector('.wc-proceed-to-checkout .checkout-button');
		var tot = document.querySelector('.cart_totals .order-total td .amount');
		if (!btn || !tot || !window.PM) { if (bar) bar.remove(); bar = null; return; }
		if (!bar) {
			bar = PM.el('div', { class: 'pm-cbar', hidden: '' });
			var t = PM.el('div', { class: 'pm-cbar__t' });
			t.appendChild(PM.el('small', null, PM.t('cart_bar_total')));
			t.appendChild(PM.el('strong'));
			bar.appendChild(t);
			bar.appendChild(PM.el('a', { class: 'pm-btn pm-btn--primary' }, PM.t('cart_bar_checkout')));
			document.body.appendChild(bar);
			var nav = document.querySelector('.pm-bnav');
			if (nav && getComputedStyle(nav).display !== 'none') bar.style.bottom = nav.offsetHeight + 'px';
		}
		bar.querySelector('strong').textContent = tot.textContent;
		bar.querySelector('a').href = btn.href;
		if (io) io.disconnect();
		if ('IntersectionObserver' in window) {
			io = new IntersectionObserver(function (en) { bar.hidden = en[0].isIntersecting; });
			io.observe(btn);
		} else bar.hidden = false;
	};
	var init = function () { enhance(); syncBar(); };
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
	if (window.jQuery) {
		window.jQuery(document.body).on('updated_wc_div updated_cart_totals', function () {
			enhance();
			syncBar();
			if (window.PM && PM.refreshCart) PM.refreshCart(true);
		});
	}
})();

/* Havale talimatı: IBAN kopyala. */
document.addEventListener('click', function (e) {
	var b = e.target.closest && e.target.closest('[data-pm-copy-iban]');
	if (!b || !navigator.clipboard) return;
	navigator.clipboard.writeText(b.getAttribute('data-pm-copy-iban')).then(function () { if (window.PM && PM.toast) PM.toast(PM.t('bacs_iban_copied')); });
});
