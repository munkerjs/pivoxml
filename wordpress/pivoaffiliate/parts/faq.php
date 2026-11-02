<?php
/**
 * Sık sorulan sorular (details/summary) + FAQPage yapısal verisi.
 *
 * @var array $pa
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $pa['faq'] ) {
	return;
}
?>
<section class="pa-sec pa-faq" aria-labelledby="pa-h-faq">
	<h2 class="pa-sec__t" id="pa-h-faq"><?php echo esc_html( pa_t( 'pa_faq' ) ); ?></h2>
	<div class="pa-faq__list">
		<?php foreach ( $pa['faq'] as $i => $f ) : ?>
			<details class="pa-faq__item"<?php echo 0 === $i ? ' open' : ''; ?>>
				<summary><?php echo esc_html( $f['q'] ); ?><?php echo function_exists( 'pm_icon' ) ? pm_icon( 'chevron-down' ) : ''; // phpcs:ignore ?></summary>
				<p><?php echo esc_html( $f['a'] ); ?></p>
			</details>
		<?php endforeach; ?>
	</div>
	<?php pa_faq_jsonld( $pa['faq'] ); ?>
</section>
