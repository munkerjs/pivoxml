<?php
/**
 * Sık sorulan sorular (details/summary) + FAQPage yapısal verisi (yalnız görünen sorular).
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $d['faq'] ) {
	return;
}
?>
<section class="pa-sec2" id="pa-faq" aria-labelledby="pa-h-faq">
	<h2 class="pa-sec2__t" id="pa-h-faq"><?php echo esc_html( pa_t( 'pa_faq' ) ); ?></h2>
	<div class="pa-faq">
		<?php foreach ( $d['faq'] as $pa_i => $pa_f ) : ?>
			<details class="pa-faq__item"<?php echo 0 === $pa_i ? ' open' : ''; ?>>
				<summary><span><?php echo esc_html( $pa_f['q'] ); ?></span><?php echo pa_icon( 'chevron-down' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></summary>
				<p><?php echo esc_html( $pa_f['a'] ); ?></p>
			</details>
		<?php endforeach; ?>
	</div>
	<?php pa_print_jsonld( pa_jsonld_faq( $d['faq'] ) ); ?>
</section>
