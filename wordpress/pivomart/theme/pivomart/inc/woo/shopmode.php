<?php
/**
 * Mağaza modu (Pivomart → Mağaza modu):
 *  - Katalog modu: fiyatlar, sepete ekle, sepet ve ödeme gizlenir (mağaza yöneticisi normal görür — deneme için).
 *  - Üye girişi olmadan fiyat yok: misafire fiyat yerine giriş çağrısı; sepete ekleme kapalı.
 * Ürün satın alınamaz yapılır (woocommerce_is_purchasable) — WooCommerce düğmeleri, Store API ve temanın kart/çekmece
 * düğmeleri aynı kuralı izler; kalan sepet simgeleri gövde sınıfıyla (pm-noprice) CSS'te gizlenir.
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** Katalog modu bu ziyaretçi için açık mı? */
function pm_catalog_mode(): bool {
	return (bool) Settings::get( 'shop.catalog', false ) && ! current_user_can( 'manage_woocommerce' );
}

/** Fiyatlar yalnız üyelere mi (ve bu ziyaretçi misafir mi)? */
function pm_login_prices(): bool {
	return (bool) Settings::get( 'shop.login_prices', false ) && ! is_user_logged_in();
}

function pm_prices_hidden(): bool {
	return pm_catalog_mode() || pm_login_prices();
}

/** Fiyat yerine gösterilen HTML (katalog metni ya da giriş çağrısı). */
function pm_hidden_price_html(): string {
	if ( pm_catalog_mode() ) {
		$t = trim( (string) Settings::get( 'shop.catalog_text', '' ) );
		return '' !== $t ? '<span class="pm-price-note">' . esc_html( $t ) . '</span>' : '';
	}
	$t   = trim( (string) Settings::get( 'shop.login_text', '' ) );
	$t   = '' !== $t ? $t : pm_txt( 'shop_login_prices' );
	$url = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : wp_login_url();
	return '<a class="pm-price-login" href="' . esc_url( $url ) . '" data-pm-open="account" rel="nofollow">' . pm_icon( 'lock' ) . '<span>' . esc_html( $t ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- sabit SVG.
}

add_filter(
	'woocommerce_get_price_html',
	static function ( $html ) {
		return pm_prices_hidden() ? pm_hidden_price_html() : $html;
	},
	200 // Tema (15, 20) ve PivoXML "Fiyat Sorunuz" (100) süzgeçlerinden sonra.
);
add_filter( 'woocommerce_is_purchasable', static fn( $v ) => pm_prices_hidden() ? false : $v, 200 );
add_filter( 'woocommerce_variation_is_purchasable', static fn( $v ) => pm_prices_hidden() ? false : $v, 200 );
add_filter( 'woocommerce_variation_price_html', static fn( $h ) => pm_prices_hidden() ? '' : $h, 200 );

add_filter(
	'body_class',
	static function ( array $c ) {
		if ( pm_prices_hidden() ) {
			$c[] = 'pm-noprice';
			$c[] = pm_catalog_mode() ? 'pm-catalog' : 'pm-loginprice';
		}
		return $c;
	}
);

// Katalog modunda sepet ve ödeme sayfası açılmaz (anasayfaya); giriş modunda misafir girişe yönlendirilir.
add_action(
	'template_redirect',
	static function () {
		if ( ! pm_prices_hidden() || ! function_exists( 'is_cart' ) || ! ( is_cart() || is_checkout() ) || is_wc_endpoint_url( 'order-received' ) ) {
			return;
		}
		wp_safe_redirect( pm_catalog_mode() ? home_url( '/' ) : wc_get_page_permalink( 'myaccount' ) );
		exit;
	},
	5
);
