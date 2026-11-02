<?php
/**
 * Üst blok: galeri (Pivomart) + başlık, karar özeti, "kimler için", Amazon butonu, not, ortaklık açıklaması, tarih.
 *
 * @var array      $pa
 * @var WC_Product $product
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$cats = wc_get_product_term_ids( $product->get_id(), 'product_cat' );
$cat  = $cats ? get_term( (int) $cats[0], 'product_cat' ) : null;
?>
<div class="pm-pd__top pa-hero">
	<div class="pm-pd__media">
		<?php
		if ( function_exists( 'pm_product_gallery' ) ) {
			pm_product_gallery();
		} else {
			woocommerce_show_product_images();
		}
		?>
	</div>
	<div class="pm-pd__summary pa-hero__summary">
		<?php if ( $pa['brand'] || ( $cat && ! is_wp_error( $cat ) ) ) : ?>
			<div class="pa-hero__meta">
				<?php if ( $cat && ! is_wp_error( $cat ) ) : ?>
					<a href="<?php echo esc_url( get_term_link( $cat ) ); ?>"><?php echo esc_html( $cat->name ); ?></a>
				<?php endif; ?>
				<?php if ( $pa['brand'] ) : ?>
					<span class="pa-hero__brand"><?php echo esc_html( $pa['brand'] ); ?></span>
				<?php endif; ?>
			</div>
		<?php endif; ?>
		<h1 class="product_title entry-title pa-hero__title"><?php echo esc_html( $product->get_name() ); ?></h1>
		<?php if ( $pa['verdict'] ) : ?>
			<p class="pa-hero__verdict"><?php echo esc_html( $pa['verdict'] ); ?></p>
		<?php elseif ( $product->get_short_description() ) : ?>
			<div class="pa-hero__verdict"><?php echo wp_kses_post( wpautop( $product->get_short_description() ) ); ?></div>
		<?php endif; ?>
		<?php if ( $pa['best_for'] ) : ?>
			<div class="pa-bestfor">
				<span class="pa-bestfor__t"><?php echo esc_html( pa_t( 'pa_best_for' ) ); ?></span>
				<ul class="pa-chips">
					<?php foreach ( $pa['best_for'] as $chip ) : ?>
						<li class="pa-chip"><?php echo esc_html( $chip ); ?></li>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>
		<?php if ( $pa['unavailable'] ) : ?>
			<p class="pa-unavail" role="status"><?php echo esc_html( pa_t( 'pa_unavailable' ) ); ?></p>
		<?php endif; ?>
		<div class="pa-cta" data-pa-cta>
			<?php echo pa_buy_button( $product, 'pa_buy', 'pm-btn--block pa-buy--lg' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			<?php $note = pa_t( 'pa_buy_note' ); ?>
			<?php if ( '' !== $note && 'pa_buy_note' !== $note ) : ?>
				<p class="pa-cta__note"><?php echo esc_html( $note ); ?></p>
			<?php endif; ?>
		</div>
		<?php $disc = pa_t( 'pa_disclosure' ); ?>
		<?php if ( '' !== $disc && 'pa_disclosure' !== $disc ) : ?>
			<p class="pa-disclosure"><?php echo esc_html( $disc ); ?></p>
		<?php endif; ?>
		<?php
		if ( $pa['updated'] && pa_opt( 'updated', true ) ) {
			$ts = strtotime( $pa['updated'] );
			if ( $ts ) {
				echo '<p class="pa-updated">' . esc_html( pa_t( 'pa_updated', array( 'tarih' => wp_date( get_option( 'date_format' ), $ts ) ) ) ) . '</p>';
			}
		}
		?>
	</div>
</div>
