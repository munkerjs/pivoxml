<?php
/**
 * Theme Builder — ürün sayfası şablonu (VST_Theme_Builder::template_include).
 *
 * WooCommerce'in single-product.php'si yerine: header/footer korunur, ürün döngüsü kurulur (global $product),
 * içerik atanan vst_block'tan (Elementor + "Ürün Sayfası Öğesi" widget'ları) gelir. WooCommerce'in ürün öncesi/
 * sonrası kancaları (bildirimler, eklenti ekleri) çalışmaya devam eder. Ürün şeması eklentinin VST_Schema'sından
 * (wp_head) gelir → şablonda özet kancası çalışmasa da Merchant/Rich Results verisi eksilmez.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header( 'shop' );

$vst_tb = (int) apply_filters( 'vst_theme_builder_single_block', 0 );

echo '<main id="main" class="vst-tb vst-tb-single">';
while ( have_posts() ) {
	the_post();
	do_action( 'woocommerce_before_single_product' );
	if ( post_password_required() ) {
		echo get_the_password_form(); // phpcs:ignore WordPress.Security.EscapeOutput
		continue;
	}
	global $product;
	echo '<div id="product-' . (int) get_the_ID() . '" class="' . esc_attr( implode( ' ', wc_get_product_class( 'vst-tb-product', $product ) ) ) . '">';
	echo VST_Blocks::render_block( $vst_tb ); // phpcs:ignore WordPress.Security.EscapeOutput -- Elementor şablon çıktısı (site kendi içeriği)
	echo '</div>';
	do_action( 'woocommerce_after_single_product' );
}
echo '</main>';

get_footer( 'shop' );
