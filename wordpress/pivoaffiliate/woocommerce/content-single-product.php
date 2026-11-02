<?php
/**
 * Tek ürün (PivoAffiliate). Harici (affiliate) üründe inceleme sayfası düzeni; diğer ürün tiplerinde Pivomart şablonu.
 * WooCommerce'in before/after kancaları korunur (yapısal veri, bildirimler, eklentiler).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

global $product;

if ( ! pa_is_affiliate( $product ) ) {
	include get_template_directory() . '/woocommerce/content-single-product.php';
	return;
}

do_action( 'woocommerce_before_single_product' );

if ( post_password_required() ) {
	echo get_the_password_form(); // phpcs:ignore WordPress.Security.EscapeOutput
	return;
}

$pa = pa_product_data( $product->get_id() );
?>
<article id="product-<?php the_ID(); ?>" <?php wc_product_class( 'pm-pd pa-pd', $product ); ?>>
	<?php pa_part( 'hero', $pa ); ?>
	<div class="pa-pd__body">
		<?php
		foreach ( array( 'highlights', 'pros-cons', 'review', 'specs', 'videos', 'faq' ) as $pa_section ) {
			pa_part( $pa_section, $pa );
		}
		?>
	</div>
	<?php
	if ( function_exists( 'pm_part_related' ) ) {
		pm_part_related();
	}
	pa_part( 'sticky-cta', $pa );
	?>
</article>
<?php
do_action( 'woocommerce_after_single_product' );
