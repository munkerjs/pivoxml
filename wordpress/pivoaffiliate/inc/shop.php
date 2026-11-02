<?php
/**
 * Sepetsiz yapı: affiliate sitesinde satış yok. Sepet/ödeme/hesap sayfaları ana sayfaya gider, ürünler satın alınamaz,
 * header ve mobil çubuktaki sepet/hesap öğeleri gövde sınıfıyla (pa-site) CSS'te gizlenir. Favoriler kalır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_filter( 'body_class', static fn( array $c ): array => array_merge( $c, array( 'pa-site' ) ) );

// Harici ürün zaten satın alınamaz; elle eklenmiş basit ürünler de sepete girmesin.
add_filter( 'woocommerce_is_purchasable', '__return_false', 99 );

add_action(
	'template_redirect',
	static function () {
		if ( ! function_exists( 'is_cart' ) || current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		if ( is_cart() || is_checkout() || ( is_account_page() && ! is_user_logged_in() ) ) {
			wp_safe_redirect( home_url( '/' ), 302 );
			exit;
		}
	}
);

// Sepet parçaları (mini sepet, sepet çekmecesi verisi) gereksiz istek yapmasın.
add_action(
	'wp_enqueue_scripts',
	static function () {
		wp_dequeue_script( 'wc-cart-fragments' );
	},
	100
);
