<?php
/**
 * Mağaza kenar çubuğu (ürün arşivleri) — solda filtre sütunu.
 *
 * `get_sidebar( 'shop' )` ile inc/woo.php'deki sarmalayıcının İÇİNDEN çağrılır (WooCommerce'in
 * kendi `woocommerce_sidebar` kancası container kapandıktan sonra çalıştığı için kullanılmıyor).
 *
 * Satıcı widget alanına bir şey koymadıysa WooCommerce'in KENDİ filtre widget'larını basarız:
 * kategori sayfası kutudan çıkar çıkmaz filtreli çalışsın (boş sütun göstermeyiz).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<aside class="vt-sidebar vt-shop-sidebar" aria-label="<?php esc_attr_e( 'Product filters', 'velocity-theme' ); ?>">
	<div class="vt-filters-head">
		<span><?php esc_html_e( 'Filters', 'velocity-theme' ); ?></span>
		<button type="button" class="vt-filters-close" aria-label="<?php esc_attr_e( 'Close', 'velocity-theme' ); ?>"><?php echo vt_icon( 'close' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></button>
	</div>
	<?php
	if ( is_active_sidebar( 'shop-sidebar' ) ) {
		dynamic_sidebar( 'shop-sidebar' );
	} elseif ( class_exists( 'WC_Widget_Product_Categories' ) ) {
		// Yalnız kategoriler yeterli — fiyat/puan filtreleri kaldırıldı (istek üzerine).
		the_widget(
			'WC_Widget_Product_Categories',
			array( 'title' => __( 'Categories', 'velocity-theme' ), 'hierarchical' => 1, 'show_children_only' => 0 ),
			array( 'before_widget' => '<div class="vt-widget">', 'after_widget' => '</div>', 'before_title' => '<h4 class="vt-widget-title">', 'after_title' => '</h4>' )
		);
	}
	?>
</aside>
