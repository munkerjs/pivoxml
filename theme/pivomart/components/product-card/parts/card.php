<?php
/**
 * Kart işaretlemesi. Değişkenler: $product (WC_Product), $d (pm_card_data), $mod (varyant).
 * Kanca sırası WooCommerce content-product.php ile aynıdır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_card_product = $product; // Yerel değişken (Render::variant) — "global" bildirimi onu ezmeden önce sakla.
global $product;
$product = $pm_card_product; // phpcs:ignore WordPress.WP.GlobalVariablesOverride -- döngü kancaları global $product bekler.
$pm_sizes = 'list' === $mod ? '160px' : '(min-width:1280px) 300px, (min-width:768px) 30vw, 46vw';
?>
<li <?php wc_product_class( 'pm-card pm-card--' . $mod . ( $d['in_stock'] ? '' : ' is-oos' ), $product ); ?> data-pm-c="product-card">
	<?php do_action( 'woocommerce_before_shop_loop_item' ); ?>
	<div class="pm-card__media">
		<a class="pm-card__img" href="<?php echo esc_url( $d['url'] ); ?>" tabindex="-1" aria-hidden="true">
			<?php
			if ( $d['image'] ) {
				echo wp_get_attachment_image( $d['image'], 'woocommerce_thumbnail', false, array( 'class' => 'pm-card__i1', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => $pm_sizes, 'alt' => $d['title'] ) );
			} else {
				echo wc_placeholder_img( 'woocommerce_thumbnail', array( 'class' => 'pm-card__i1' ) ); // phpcs:ignore WordPress.Security.EscapeOutput
			}
			if ( $d['image2'] ) {
				echo wp_get_attachment_image( $d['image2'], 'woocommerce_thumbnail', false, array( 'class' => 'pm-card__i2', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => $pm_sizes, 'alt' => '' ) );
			}
			?>
		</a>
		<?php if ( $d['badges'] ) : ?>
			<div class="pm-card__badges">
				<?php foreach ( $d['badges'] as $b ) : ?>
					<span class="pm-badge pm-badge--<?php echo esc_attr( $b['type'] ); ?>"><?php echo esc_html( $b['label'] ); ?></span>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
		<div class="pm-card__acts">
			<button type="button" class="pm-card__act" data-pm-wish="<?php echo esc_attr( $d['id'] ); ?>" aria-label="Favorilere ekle" aria-pressed="false"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?></button>
			<button type="button" class="pm-card__act" data-pm-qv="<?php echo esc_attr( $d['id'] ); ?>" aria-label="Hızlı bak"><?php echo pm_icon( 'eye' ); // phpcs:ignore ?></button>
		</div>
		<?php do_action( 'woocommerce_before_shop_loop_item_title' ); ?>
	</div>
	<div class="pm-card__body">
		<?php if ( $d['brand'] ) : ?>
			<?php if ( $d['brand']['url'] ) : ?>
				<a class="pm-card__brand" href="<?php echo esc_url( $d['brand']['url'] ); ?>"><?php echo esc_html( $d['brand']['name'] ); ?></a>
			<?php else : ?>
				<span class="pm-card__brand"><?php echo esc_html( $d['brand']['name'] ); ?></span>
			<?php endif; ?>
		<?php endif; ?>
		<h3 class="pm-card__t"><a href="<?php echo esc_url( $d['url'] ); ?>"><?php echo esc_html( $d['title'] ); ?></a></h3>
		<?php do_action( 'woocommerce_shop_loop_item_title' ); ?>
		<div class="pm-card__meta">
			<?php do_action( 'woocommerce_after_shop_loop_item_title' ); ?>
		</div>
		<div class="pm-card__buy">
			<?php woocommerce_template_loop_add_to_cart( array( 'class' => implode( ' ', array_filter( array( 'button', 'pm-btn', 'pm-btn--sm', 'pm-card__cart', 'product_type_' . $product->get_type(), $product->is_purchasable() && $product->is_in_stock() ? 'add_to_cart_button' : '', $product->supports( 'ajax_add_to_cart' ) && $product->is_purchasable() && $product->is_in_stock() ? 'ajax_add_to_cart' : '' ) ) ) ) ); ?>
		</div>
	</div>
	<?php do_action( 'woocommerce_after_shop_loop_item' ); ?>
</li>
