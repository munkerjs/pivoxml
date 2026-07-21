<?php
/**
 * Mağaza kenar çubuğu (ürün arşivleri) — filtre / katmanlı gezinme widget'ları.
 *
 * `get_sidebar( 'shop' )` ile inc/woo.php'deki sarmalayıcının İÇİNDEN çağrılır (WooCommerce'in
 * kendi `woocommerce_sidebar` kancası container kapandıktan sonra çalıştığı için kullanılmıyor).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! is_active_sidebar( 'shop-sidebar' ) ) {
	return;
}
?>
<aside class="vt-sidebar vt-shop-sidebar" aria-label="<?php esc_attr_e( 'Ürün filtreleri', 'velocity-theme' ); ?>">
	<?php dynamic_sidebar( 'shop-sidebar' ); ?>
</aside>
