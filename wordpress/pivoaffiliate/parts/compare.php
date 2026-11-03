<?php
/**
 * Karşılaştırma tablosu: bu ürün + aynı kategoriden benzerleri, ortak teknik özellikler (fiyat YOK). Sütun başında görsel +
 * ad (incelemeye bağlantı), sonda "Kimler için" ve platform bağlantısı. Dar ekranda tablo kendi kutusunda yatay kayar.
 * Blog kısa kodu [pa_compare] da bunu kullanır (args.standalone; satırlar burada hesaplanır).
 *
 * @var array $d
 * @var array $args ids (ilk = bu ürün), rows (pa_compare_rows), standalone
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_ids = array_map( 'intval', (array) ( $args['ids'] ?? array() ) );
$pa_all = array();
foreach ( $pa_ids as $pa_id ) {
	$pa_all[ $pa_id ] = pa_product_data( $pa_id );
}
$pa_rows = $args['rows'] ?? pa_compare_rows( array_map( static fn( $x ) => array( 'id' => $x['id'], 'specs' => $x['specs'] ), array_values( $pa_all ) ) );
if ( count( $pa_all ) < 2 || ( ! $pa_rows && empty( $args['standalone'] ) ) ) {
	return;
}
$pa_first = empty( $args['standalone'] ) ? (int) $d['id'] : 0;
$pa_hid   = $pa_first ? 'pa-h-compare' : wp_unique_id( 'pa-h-cmp-' ); // kısa kod bir yazıda birden çok kez olabilir
?>
<section class="pa-sec2"<?php echo $pa_first ? ' id="pa-compare"' : ''; ?> aria-labelledby="<?php echo esc_attr( $pa_hid ); ?>">
	<h2 class="pa-sec2__t" id="<?php echo esc_attr( $pa_hid ); ?>"><?php echo esc_html( pa_t( 'pa_compare' ) ); ?></h2>
	<?php if ( $pa_first ) : ?>
		<p class="pa-sec2__d"><?php echo esc_html( pa_t( 'pa_compare_intro' ) ); ?></p>
	<?php endif; ?>
	<div class="pa-tablewrap" tabindex="0" role="region" aria-labelledby="<?php echo esc_attr( $pa_hid ); ?>">
		<table class="pa-cmp">
			<caption class="pa-sr"><?php echo esc_html( pa_t( 'pa_compare' ) ); ?></caption>
			<thead>
				<tr>
					<th scope="col" class="pa-cmp__corner"><?php echo esc_html( pa_t( 'pa_compare_feature' ) ); ?></th>
					<?php foreach ( $pa_all as $pa_id => $pa_x ) : ?>
						<th scope="col"<?php echo $pa_id === $pa_first ? ' class="is-current"' : ''; ?>>
							<a class="pa-cmp__p" href="<?php echo esc_url( $pa_x['permalink'] ); ?>">
								<?php echo $pa_x['image_id'] ? wp_get_attachment_image( $pa_x['image_id'], 'thumbnail', false, array( 'alt' => '', 'loading' => 'lazy' ) ) : ''; ?>
								<span><?php echo esc_html( $pa_x['name'] ); ?></span>
							</a>
							<?php if ( $pa_id === $pa_first ) : ?>
								<span class="pa-tag"><?php echo esc_html( pa_t( 'pa_this_product' ) ); ?></span>
							<?php endif; ?>
						</th>
					<?php endforeach; ?>
				</tr>
			</thead>
			<tbody>
				<?php
				$pa_has_bf = (bool) array_filter( array_column( $pa_all, 'best_for' ) );
				if ( $pa_has_bf ) :
					?>
					<tr>
						<th scope="row"><?php echo esc_html( pa_t( 'pa_best_for' ) ); ?></th>
						<?php foreach ( $pa_all as $pa_x ) : ?>
							<td><?php echo esc_html( implode( ', ', array_slice( $pa_x['best_for'], 0, 2 ) ) ); ?></td>
						<?php endforeach; ?>
					</tr>
				<?php endif; ?>
				<?php if ( array_filter( array_column( $pa_all, 'brand' ) ) ) : ?>
					<tr>
						<th scope="row"><?php echo esc_html( pa_t( 'pa_brand' ) ); ?></th>
						<?php foreach ( $pa_all as $pa_x ) : ?>
							<td><?php echo esc_html( $pa_x['brand'] ); ?></td>
						<?php endforeach; ?>
					</tr>
				<?php endif; ?>
				<?php foreach ( $pa_rows as $pa_r ) : ?>
					<tr>
						<th scope="row"><?php echo esc_html( $pa_r['name'] ); ?></th>
						<?php foreach ( array_keys( $pa_all ) as $pa_id ) : ?>
							<td><?php echo '' !== ( $pa_r['values'][ $pa_id ] ?? '' ) ? esc_html( $pa_r['values'][ $pa_id ] ) : '<span aria-hidden="true">—</span>'; ?></td>
						<?php endforeach; ?>
					</tr>
				<?php endforeach; ?>
				<tr class="pa-cmp__cta">
					<th scope="row"><span class="pa-sr"><?php echo esc_html( pa_t( 'read_review' ) ); ?></span></th>
					<?php foreach ( $pa_all as $pa_x ) : ?>
						<td>
							<?php echo pa_buy_link( $pa_x, 'pa_card_buy', 'pa-btn pa-btn--sm pa-btn--buy' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
						</td>
					<?php endforeach; ?>
				</tr>
			</tbody>
		</table>
	</div>
</section>
