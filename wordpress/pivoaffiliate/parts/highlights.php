<?php
/**
 * Öne çıkanlar: başlık + ton (olumlu/karışık/olumsuz) + kısa özgün metin. Amazon sayısı/yüzdesi gösterilmez.
 *
 * @var array $pa
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $pa['highlights'] ) {
	return;
}
?>
<section class="pa-sec pa-highlights" aria-labelledby="pa-h-highlights">
	<h2 class="pa-sec__t" id="pa-h-highlights"><?php echo esc_html( pa_t( 'pa_highlights' ) ); ?></h2>
	<ul class="pa-hl">
		<?php foreach ( $pa['highlights'] as $h ) : ?>
			<li class="pa-hl__item pa-tone--<?php echo esc_attr( $h['tone'] ); ?>">
				<span class="pa-hl__tone"><?php echo esc_html( pa_t( 'pa_tone_' . $h['tone'] ) ); ?></span>
				<h3 class="pa-hl__t"><?php echo esc_html( $h['title'] ); ?></h3>
				<?php if ( $h['text'] ) : ?>
					<p class="pa-hl__d"><?php echo esc_html( $h['text'] ); ?></p>
				<?php endif; ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
