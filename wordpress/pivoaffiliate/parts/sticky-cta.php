<?php
/**
 * Mobil yapışkan çubuk (ANA teklif): üstteki bağlantı ekrandan yukarı çıkınca görünür (pa.js, IntersectionObserver). Yalnız mobil (CSS).
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! pa_opt( 'product.sticky', true ) || empty( $d['offer'] ) ) {
	return;
}
?>
<div class="pa-sbar" data-pa-sbar hidden>
	<?php echo $d['image_id'] ? wp_get_attachment_image( $d['image_id'], 'thumbnail', false, array( 'class' => 'pa-sbar__img', 'loading' => 'lazy', 'alt' => '' ) ) : ''; ?>
	<span class="pa-sbar__t"><?php echo esc_html( $d['name'] ); ?></span>
	<?php echo pa_buy_link( $d, 'pa_sticky_buy', 'pa-btn pa-btn--buy pa-btn--sm' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
</div>
