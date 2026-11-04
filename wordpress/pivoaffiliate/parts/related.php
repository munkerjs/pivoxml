<?php
/**
 * Benzer ürünler (aynı en özel kategori).
 *
 * @var array $d
 * @var array $args ids
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_ids = array_map( 'intval', (array) ( $args['ids'] ?? array() ) );
if ( ! $pa_ids ) {
	return;
}
?>
<section class="pa-wrap pa-sec pa-related" aria-labelledby="pa-h-related">
	<?php pa_box_head( pa_t( 'pa_related' ), '', 'pa-h-related' ); ?>
	<div class="pa-grid pa-grid--4">
		<?php
		foreach ( $pa_ids as $pa_id ) {
			pa_product_card( $pa_id );
		}
		?>
	</div>
</section>
