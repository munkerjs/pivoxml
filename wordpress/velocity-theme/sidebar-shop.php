<?php
/**
 * Mağaza kenar çubuğu (ürün arşivleri) — solda filtre sütunu.
 *
 * `get_sidebar( 'shop' )` ile inc/woo.php'deki sarmalayıcının İÇİNDEN çağrılır (WooCommerce'in
 * kendi `woocommerce_sidebar` kancası container kapandıktan sonra çalıştığı için kullanılmıyor).
 *
 * Satıcı widget alanına bir şey koymadıysa WooCommerce'in KENDİ kategori widget'ını + ayarla açılan ek
 * filtreleri basarız: kategori sayfası kutudan çıkar çıkmaz filtreli çalışsın (boş sütun göstermeyiz).
 * `data-vt-shop-region` = AJAX gezinmede yenilenen bölge (inc/filters.php).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<aside class="vt-sidebar vt-shop-sidebar" data-vt-shop-region="filters" aria-label="<?php esc_attr_e( 'Product filters', 'velocity-theme' ); ?>">
	<div class="vt-filters-head">
		<span><?php esc_html_e( 'Filters', 'velocity-theme' ); ?></span>
		<button type="button" class="vt-filters-close" aria-label="<?php esc_attr_e( 'Close', 'velocity-theme' ); ?>"><?php echo vt_icon( 'close' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></button>
	</div>
	<?php
	if ( is_active_sidebar( 'shop-sidebar' ) ) {
		dynamic_sidebar( 'shop-sidebar' );
	} elseif ( class_exists( 'WC_Widget_Product_Categories' ) ) {
		// Varsayılan yalnız kategoriler (istek üzerine); fiyat/stok/nitelik filtreleri Velocity ayarından açılır.
		the_widget(
			'WC_Widget_Product_Categories',
			array( 'title' => __( 'Categories', 'velocity-theme' ), 'hierarchical' => 1, 'show_children_only' => 0 ),
			vt_filter_widget_args()
		);
		// Ayarla açılan ek filtreler (stok/indirim, fiyat, nitelikler) + seçili filtre çipleri — inc/filters.php.
		vt_shop_extra_filters();
	}
	?>
</aside>
