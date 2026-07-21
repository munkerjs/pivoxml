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
	<?php
	if ( is_active_sidebar( 'shop-sidebar' ) ) {
		dynamic_sidebar( 'shop-sidebar' );
	} else {
		// Varsayılan filtre seti (yalnız WooCommerce widget sınıfları varsa).
		if ( class_exists( 'WC_Widget_Product_Categories' ) ) {
			the_widget(
				'WC_Widget_Product_Categories',
				array( 'title' => __( 'Categories', 'velocity-theme' ), 'hierarchical' => 1, 'show_children_only' => 0 ),
				array( 'before_widget' => '<div class="vt-widget">', 'after_widget' => '</div>', 'before_title' => '<h4 class="vt-widget-title">', 'after_title' => '</h4>' )
			);
		}
		if ( class_exists( 'WC_Widget_Price_Filter' ) ) {
			the_widget(
				'WC_Widget_Price_Filter',
				array( 'title' => __( 'Filter by price', 'velocity-theme' ) ),
				array( 'before_widget' => '<div class="vt-widget">', 'after_widget' => '</div>', 'before_title' => '<h4 class="vt-widget-title">', 'after_title' => '</h4>' )
			);
		}
		if ( class_exists( 'WC_Widget_Rating_Filter' ) ) {
			the_widget(
				'WC_Widget_Rating_Filter',
				array( 'title' => __( 'Filter by rating', 'velocity-theme' ) ),
				array( 'before_widget' => '<div class="vt-widget">', 'after_widget' => '</div>', 'before_title' => '<h4 class="vt-widget-title">', 'after_title' => '</h4>' )
			);
		}
	}
	?>
</aside>
