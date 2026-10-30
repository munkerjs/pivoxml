/* Sipariş takip: önbellekli sayfada bayat nonce kalmasın diye form nonce'u sunucudan tazelenir. */
(function () {
	'use strict';
	window.PM = window.PM || {};
	PM.c = PM.c || {};
	PM.c['order-tracking'] = function (root) { PM.freshNonces(root); };
})();
