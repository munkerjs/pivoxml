/* Sepet sayfası: adet değişince sepeti otomatik güncelle (Woo'nun 'Sepeti güncelle' düğmesi). */
(function () {
	'use strict';
	var t;
	document.addEventListener('change', function (e) {
		if (!e.target.matches('.woocommerce-cart-form .qty')) return;
		clearTimeout(t);
		t = setTimeout(function () { var b = document.querySelector('.woocommerce-cart-form [name="update_cart"]'); if (b) { b.disabled = false; b.click(); } }, 500);
	});
})();
