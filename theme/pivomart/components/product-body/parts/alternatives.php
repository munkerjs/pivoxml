<?php
/**
 * "Bu ürünün alternatifleri" — Unimart satır görünümü. Her satırda döngü kancaları (liste izleme).
 * Değişkenler: $ids, $main (ana ürün).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

pm_loop_begin( 'alternatives' );
$pm_oos = ! $main->is_in_stock();
?>
<section class="pm-pd__sec pm-alts<?php echo $pm_oos ? ' is-rescue' : ''; ?>" id="pm-alternatives">
	<div class="pm-sec-head">
		<h2 class="pm-sec-head__t"><?php echo $pm_oos ? 'Stokta olan alternatifler' : 'Bu ürünün alternatifleri'; ?></h2>
	</div>
	<ul class="pm-alts__list">
		<?php
		foreach ( $ids as $pm_id ) :
			$product = wc_get_product( $pm_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride
			if ( ! $product || ! $product->is_visible() ) {
				continue;
			}
			$GLOBALS['product'] = $product;
			$pm_cats            = $product->get_category_ids();
			$pm_cat             = $pm_cats ? get_term( (int) end( $pm_cats ), 'product_cat' ) : null;
			?>
			<li <?php wc_product_class( 'pm-alt', $product ); ?>>
				<?php do_action( 'woocommerce_before_shop_loop_item' ); ?>
				<a class="pm-alt__img" href="<?php echo esc_url( $product->get_permalink() ); ?>" tabindex="-1" aria-hidden="true"><?php echo $product->get_image( 'woocommerce_gallery_thumbnail', array( 'loading' => 'lazy' ) ); // phpcs:ignore ?></a>
				<div class="pm-alt__body">
					<?php if ( $pm_cat && ! is_wp_error( $pm_cat ) ) : ?>
						<span class="pm-alt__cat"><?php echo pm_icon( 'tag' ); // phpcs:ignore ?><?php echo esc_html( $pm_cat->name ); ?></span>
					<?php endif; ?>
					<a class="pm-alt__t" href="<?php echo esc_url( $product->get_permalink() ); ?>"><?php echo esc_html( $product->get_name() ); ?></a>
					<?php if ( wc_review_ratings_enabled() && $product->get_review_count() ) : ?>
						<?php echo wc_get_rating_html( $product->get_average_rating(), $product->get_rating_count() ); // phpcs:ignore ?>
					<?php endif; ?>
				</div>
				<span class="price pm-alt__price"><?php echo wp_kses_post( $product->get_price_html() ); ?></span>
				<div class="pm-alt__buy">
					<?php
					woocommerce_template_loop_add_to_cart(
						array(
							'class' => implode( ' ', array_filter( array( 'button', 'pm-btn', 'pm-btn--sm', 'product_type_' . $product->get_type(), $product->is_purchasable() && $product->is_in_stock() ? 'add_to_cart_button' : '', $product->supports( 'ajax_add_to_cart' ) && $product->is_purchasable() && $product->is_in_stock() ? 'ajax_add_to_cart' : '' ) ) ),
						)
					);
					?>
				</div>
				<?php do_action( 'woocommerce_after_shop_loop_item' ); ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
