<?php
/**
 * Mobil yapışkan çubuk: üstteki buton ekrandan çıkınca görünür (pa.js, IntersectionObserver).
 *
 * @var WC_Product $product
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! pa_opt( 'sticky', true ) || '' === pa_buy_url( $product ) ) {
	return;
}
?>
<div class="pa-sbar" data-pa-sbar hidden>
	<?php echo wp_get_attachment_image( (int) $product->get_image_id(), 'thumbnail', false, array( 'class' => 'pa-sbar__img', 'loading' => 'lazy', 'alt' => '' ) ); ?>
	<span class="pa-sbar__t"><?php echo esc_html( $product->get_name() ); ?></span>
	<?php echo pa_buy_button( $product, 'pa_sticky_buy', 'pa-sbar__btn' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
</div>
