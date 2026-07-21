<?php
/**
 * WooCommerce entegrasyonu — sarmalayıcı markup + sağdan sepet (offcanvas).
 * NOT: WC şablonları override EDİLMEZ; yalnız sarmalayıcı + AJAX + stil.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* ---------------------------------------------- sarmalayıcı (container) */
remove_action( 'woocommerce_before_main_content', 'woocommerce_output_content_wrapper', 10 );
remove_action( 'woocommerce_after_main_content', 'woocommerce_output_content_wrapper_end', 10 );

add_action( 'woocommerce_before_main_content', 'vt_woo_wrapper_start', 10 );
function vt_woo_wrapper_start() {
	echo '<div class="vt-wrap vt-woo-wrap"><main id="main" class="vt-main">';
}
add_action( 'woocommerce_after_main_content', 'vt_woo_wrapper_end', 10 );
function vt_woo_wrapper_end() {
	echo '</main></div>';
}

/** Arşivde varsayılan 4 sütun. */
add_filter( 'loop_shop_columns', 'vt_loop_columns' );
function vt_loop_columns() {
	return 4;
}

/** Ürün kartına "Sepete Ekle" dışında hover aksiyon alanı için sarmalayıcı sınıf. */
add_filter( 'woocommerce_post_class', 'vt_product_class', 10, 2 );
function vt_product_class( $classes ) {
	$classes[] = 'vt-card';
	return $classes;
}

/* ---------------------------------------------- sağdan sepet (offcanvas) */

/** Arşivde AJAX sepete-ekle açık olsun (drawer'ın anlamı bu). */
add_filter( 'pre_option_woocommerce_enable_ajax_add_to_cart', 'vt_force_ajax_add' );
function vt_force_ajax_add() {
	return 'yes';
}

add_action( 'wp_footer', 'vt_cart_drawer' );
function vt_cart_drawer() {
	if ( ! class_exists( 'WooCommerce' ) || is_admin() ) {
		return;
	}
	echo '<div class="vt-cart-overlay" hidden></div>';
	echo '<aside class="vt-cart-drawer" aria-hidden="true" aria-label="' . esc_attr__( 'Sepetim', 'velocity-theme' ) . '">';
	echo '<div class="vt-cart-head"><span>' . esc_html__( 'Sepetim', 'velocity-theme' ) . '</span>';
	echo '<button type="button" class="vt-cart-close" aria-label="' . esc_attr__( 'Kapat', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<div class="vt-cart-body">';
	woocommerce_mini_cart();
	echo '</div>';
	echo '</aside>';
}

/** AJAX sepete-ekle sonrası tazelenen parçalar: header sayacı/tutarı + drawer gövdesi. */
add_filter( 'woocommerce_add_to_cart_fragments', 'vt_cart_fragments' );
function vt_cart_fragments( $fragments ) {
	$cart  = ( function_exists( 'WC' ) && WC()->cart ) ? WC()->cart : null;
	$count = $cart ? $cart->get_cart_contents_count() : 0;
	$total = $cart ? $cart->get_cart_subtotal() : '';

	$fragments['span.vt-cart-count'] = '<span class="vt-ic-count vt-cart-count">' . esc_html( $count ) . '</span>';
	$fragments['span.vt-cart-total'] = '<span class="vt-cart-total">' . wp_kses_post( $total ) . '</span>';

	ob_start();
	echo '<div class="vt-cart-body">';
	woocommerce_mini_cart();
	echo '</div>';
	$fragments['div.vt-cart-body'] = ob_get_clean();

	return $fragments;
}

/* ---------------------------------------------- eklenti çakışması
 * NOT: Velocity Storefront EKLENTİSİ, `function_exists('vt_header')` ile bu temayı çalışma anında
 * tespit edip kendi header/footer/side-cart render'ını ATLAR (option'a dokunulmaz → tema değişince
 * eklenti kendi chrome'una geri döner). Burada ekstra bir şey yapmaya gerek yok.
 */
