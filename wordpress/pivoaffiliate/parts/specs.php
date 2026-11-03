<?php
/**
 * Teknik özellikler tablosu (`_pa_specs`).
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $d['specs'] ) {
	return;
}
?>
<section class="pa-sec2" id="pa-specs" aria-labelledby="pa-h-specs">
	<h2 class="pa-sec2__t" id="pa-h-specs"><?php echo esc_html( pa_t( 'pa_specs' ) ); ?></h2>
	<table class="pa-specs">
		<caption class="pa-sr"><?php echo esc_html( pa_t( 'pa_specs_caption', array( 'urun' => $d['name'] ) ) ); ?></caption>
		<tbody>
			<?php foreach ( $d['specs'] as $pa_s ) : ?>
				<tr><th scope="row"><?php echo esc_html( $pa_s['name'] ); ?></th><td><?php echo esc_html( $pa_s['value'] ); ?></td></tr>
			<?php endforeach; ?>
		</tbody>
	</table>
</section>
