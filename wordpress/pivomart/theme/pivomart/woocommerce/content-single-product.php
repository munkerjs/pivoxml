<?php
/**
 * Tek ürün içeriği — WooCommerce'in content-single-product.php kanca sırası birebir korunur;
 * yalnız düzen sarmalayıcıları bizim (spec 5A.4).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

global $product;

do_action( 'woocommerce_before_single_product' );

if ( post_password_required() ) {
	echo get_the_password_form(); // phpcs:ignore WordPress.Security.EscapeOutput
	return;
}
?>
<div id="product-<?php the_ID(); ?>" <?php wc_product_class( 'pm-pd', $product ); ?>>
	<div class="pm-pd__top">
		<div class="pm-pd__media">
			<?php do_action( 'woocommerce_before_single_product_summary' ); ?>
		</div>
		<div class="summary entry-summary pm-pd__summary">
			<?php do_action( 'woocommerce_single_product_summary' ); ?>
		</div>
	</div>
	<?php do_action( 'woocommerce_after_single_product_summary' ); ?>
</div>
<?php
do_action( 'woocommerce_after_single_product' );
