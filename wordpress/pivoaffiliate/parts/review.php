<?php
/**
 * Detaylı inceleme (ürün açıklaması = PivoXML AI inceleme yazısı; izinli HTML başlık/paragraf/liste). Alt başlıklar
 * "Bu sayfada" gezinmesinde listelenir (single-product.php).
 *
 * @var array $args review{html,toc}
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_html = (string) ( $args['review']['html'] ?? '' );
if ( '' === $pa_html ) {
	return;
}
?>
<section class="pa-sec2" id="pa-review" aria-labelledby="pa-h-review">
	<h2 class="pa-sec2__t" id="pa-h-review"><?php echo esc_html( pa_t( 'pa_review' ) ); ?></h2>
	<div class="pa-prose"><?php echo wp_kses_post( $pa_html ); ?></div>
</section>
