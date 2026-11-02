<?php
/**
 * Teknik özellikler tablosu.
 *
 * @var array $pa
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $pa['specs'] ) {
	return;
}
?>
<section class="pa-sec pa-specs" aria-labelledby="pa-h-specs">
	<h2 class="pa-sec__t" id="pa-h-specs"><?php echo esc_html( pa_t( 'pa_specs' ) ); ?></h2>
	<div class="pa-specs__wrap">
		<table class="pa-specs__table">
			<tbody>
				<?php foreach ( $pa['specs'] as $s ) : ?>
					<tr><th scope="row"><?php echo esc_html( $s['name'] ); ?></th><td><?php echo esc_html( $s['value'] ); ?></td></tr>
				<?php endforeach; ?>
			</tbody>
		</table>
	</div>
</section>
