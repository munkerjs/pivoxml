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

/**
 * Mağaza kenar çubuğu bu istekte gösterilecek mi?
 * Yalnız ürün arşivlerinde ve satıcı oraya gerçekten bir widget koyduysa (filtre/katmanlı gezinme).
 */
function vt_shop_has_sidebar() {
	if ( ! function_exists( 'is_shop' ) ) {
		return false;
	}
	if ( ! ( is_shop() || is_product_taxonomy() ) ) {
		return false;
	}
	// Satıcının widget'ı varsa onu; yoksa WooCommerce'in kendi filtre widget'larını basarız
	// (bkz. sidebar-shop.php) → sütun her hâlükârda dolu.
	return is_active_sidebar( 'shop-sidebar' ) || class_exists( 'WC_Widget_Price_Filter' );
}

add_action( 'woocommerce_before_main_content', 'vt_woo_wrapper_start', 10 );
function vt_woo_wrapper_start() {
	echo '<div class="vt-wrap vt-woo-wrap' . ( vt_shop_has_sidebar() ? ' vt-has-sidebar' : '' ) . '"><main id="main" class="vt-main">';
}
add_action( 'woocommerce_after_main_content', 'vt_woo_wrapper_end', 10 );
function vt_woo_wrapper_end() {
	echo '</main>';
	if ( vt_shop_has_sidebar() ) {
		get_sidebar( 'shop' );
	}
	echo '</div>';
}

/**
 * Kenar çubuğunu KENDİMİZ (sarmalayıcının içinde) basıyoruz: WooCommerce'in `woocommerce_sidebar`
 * kancası `woocommerce_after_main_content`'ten SONRA çalışır, yani container kapandıktan sonra —
 * widget'lar sayfanın dışına düşerdi. Kancayı boşaltmazsak kenar çubuğu iki kez basılır.
 */
remove_action( 'woocommerce_sidebar', 'woocommerce_get_sidebar', 10 );

/** Arşiv sütun sayısı — Velocity ayarından (masaüstü değeri; tablet/mobil CSS değişkeniyle). */
add_filter( 'loop_shop_columns', 'vt_loop_columns' );
function vt_loop_columns() {
	$c = vt_columns_conf();
	return $c['desktop'];
}

/** Ürün kartına "Sepete Ekle" dışında hover aksiyon alanı için sarmalayıcı sınıf. */
add_filter( 'woocommerce_post_class', 'vt_product_class', 10, 2 );
function vt_product_class( $classes ) {
	$classes[] = 'vt-card';
	return $classes;
}

/* ---------------------------------------------- sağdan sepet (offcanvas) */

/**
 * Arşivde AJAX sepete-ekle açık olsun (drawer'ın anlamı bu). YALNIZ ÖN YÜZDE zorlarız:
 * yönetimde de zorlasaydık WooCommerce > Ayarlar > Ürünler'deki kutu her zaman işaretli görünür,
 * satıcı kapatsa bile geri gelirdi (yalan söyleyen arayüz).
 */
add_filter( 'pre_option_woocommerce_enable_ajax_add_to_cart', 'vt_force_ajax_add' );
function vt_force_ajax_add( $value ) {
	return is_admin() ? $value : 'yes';
}

add_action( 'wp_footer', 'vt_cart_drawer' );
function vt_cart_drawer() {
	if ( ! class_exists( 'WooCommerce' ) || is_admin() ) {
		return;
	}
	// Perdenin görünürlüğü CSS'te body.vt-cart-open ile yönetilir (bkz. theme.css) — `hidden`
	// özniteliği KULLANILMAZ; JS onu geri koymayı unutursa site tıklanamaz hale gelirdi.
	echo '<div class="vt-cart-overlay"></div>';
	echo '<aside class="vt-cart-drawer" aria-hidden="true" aria-label="' . esc_attr__( 'My Cart', 'velocity-theme' ) . '">';
	echo '<div class="vt-cart-head"><span>' . esc_html__( 'My Cart', 'velocity-theme' ) . '</span>';
	echo '<button type="button" class="vt-cart-close" aria-label="' . esc_attr__( 'Close', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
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
