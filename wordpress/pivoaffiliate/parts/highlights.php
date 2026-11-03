<?php
/**
 * Kullanıcılar ne diyor: müşteri geri bildirimlerinin özgün özeti (PivoXML AI içerik; `_pa_highlights`).
 * Güvenli mod: birebir yorum, puan, sayı/yüzde YOK; özet olduğu belirtilir.
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $d['highlights'] ) {
	return;
}
$pa_icons = array( 'positive' => 'circle-check', 'mixed' => 'message-circle', 'negative' => 'alert-triangle' );
?>
<section class="pa-sec2" id="pa-highlights" aria-labelledby="pa-h-highlights">
	<h2 class="pa-sec2__t" id="pa-h-highlights"><?php echo esc_html( pa_t( 'pa_highlights' ) ); ?></h2>
	<p class="pa-sec2__d"><?php echo esc_html( pa_t( 'pa_highlights_note' ) ); ?></p>
	<ul class="pa-hl">
		<?php foreach ( $d['highlights'] as $pa_h ) : ?>
			<li class="pa-hl__item pa-tone--<?php echo esc_attr( $pa_h['tone'] ); ?>">
				<span class="pa-hl__tone"><?php echo pa_icon( $pa_icons[ $pa_h['tone'] ] ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'pa_tone_' . $pa_h['tone'] ) ); ?></span>
				<h3 class="pa-hl__t"><?php echo esc_html( $pa_h['title'] ); ?></h3>
				<?php if ( '' !== $pa_h['text'] ) : ?>
					<p class="pa-hl__d"><?php echo esc_html( $pa_h['text'] ); ?></p>
				<?php endif; ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
