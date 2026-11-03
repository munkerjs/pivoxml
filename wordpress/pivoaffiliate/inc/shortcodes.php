<?php
/**
 * Blog yazılarında kullanılan kısa kodlar:
 *   [pa_product id="123"]          → ürün kutusu (görsel, ad, kısa karar, inceleme + platform bağlantısı)
 *   [pa_compare ids="12,34,56"]    → ürünlerin ortak özellik karşılaştırma tablosu (fiyatsız)
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_shortcode(
	'pa_product',
	static function ( $atts ) {
		$id = absint( shortcode_atts( array( 'id' => 0 ), (array) $atts )['id'] );
		if ( ! $id || 'product' !== get_post_type( $id ) || 'publish' !== get_post_status( $id ) ) {
			return '';
		}
		$d = pa_product_data( $id );
		ob_start();
		?>
		<aside class="pa-pbox">
			<a class="pa-pbox__img" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo $d['image_id'] ? wp_get_attachment_image( $d['image_id'], 'woocommerce_thumbnail', false, array( 'alt' => '', 'loading' => 'lazy' ) ) : ''; ?></a>
			<div class="pa-pbox__body">
				<p class="pa-pbox__t"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></p>
				<?php if ( '' !== $d['verdict'] ) : ?>
					<p class="pa-pbox__d"><?php echo esc_html( pa_clip( $d['verdict'], 180 ) ); ?></p>
				<?php endif; ?>
				<div class="pa-pbox__cta">
					<a class="pa-btn pa-btn--sm pa-btn--ghost" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( pa_t( 'read_review' ) ); ?></a>
					<?php echo pa_buy_link( $d, 'pa_card_buy', 'pa-btn pa-btn--sm pa-btn--buy' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
				</div>
			</div>
		</aside>
		<?php
		return (string) ob_get_clean();
	}
);

add_shortcode(
	'pa_compare',
	static function ( $atts ) {
		$ids = array_values( array_filter( array_map( 'absint', explode( ',', (string) shortcode_atts( array( 'ids' => '' ), (array) $atts )['ids'] ) ) ) );
		$ids = array_values( array_filter( array_unique( $ids ), static fn( $i ) => 'product' === get_post_type( $i ) && 'publish' === get_post_status( $i ) ) );
		if ( count( $ids ) < 2 ) {
			return '';
		}
		ob_start();
		pa_part( 'compare', pa_product_data( $ids[0] ), array( 'ids' => array_slice( $ids, 0, 4 ), 'standalone' => true ) );
		return (string) ob_get_clean();
	}
);
