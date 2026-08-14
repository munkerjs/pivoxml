<?php
/**
 * Sipariş özeti (checkout sağ sütun) — Velocity override.
 *
 * WooCommerce varsayılanına SADIK kalır (tüm tfoot/kupon/kargo/vergi/toplam satırları + aksiyon hook'ları
 * korunur) — yalnız ürün satırı zenginleştirilir: GÖRSEL + SKU + düzenlenebilir ADET inputu. Adet değişince
 * theme.js sepeti günceller ve `update_checkout` tetikler (WC özeti yeniden çizer).
 *
 * @see https://docs.woocommerce.com/document/template-structure/
 * @package WooCommerce\Templates
 * @version 5.2.0
 */

defined( 'ABSPATH' ) || exit;
?>
<table class="shop_table woocommerce-checkout-review-order-table vt-co-table">
	<thead>
		<tr>
			<th class="product-name"><?php esc_html_e( 'Product', 'woocommerce' ); ?></th>
			<th class="product-total"><?php esc_html_e( 'Subtotal', 'woocommerce' ); ?></th>
		</tr>
	</thead>
	<tbody>
		<?php
		do_action( 'woocommerce_review_order_before_cart_contents' );

		foreach ( WC()->cart->get_cart() as $cart_item_key => $cart_item ) {
			$_product = apply_filters( 'woocommerce_cart_item_product', $cart_item['data'], $cart_item, $cart_item_key );

			if ( $_product && $_product->exists() && $cart_item['quantity'] > 0 && apply_filters( 'woocommerce_checkout_cart_item_visible', true, $cart_item, $cart_item_key ) ) {
				$vt_name = apply_filters( 'woocommerce_cart_item_name', $_product->get_name(), $cart_item, $cart_item_key );
				$vt_sku  = $_product->get_sku();
				$vt_qty  = (int) $cart_item['quantity'];
				?>
				<tr class="<?php echo esc_attr( apply_filters( 'woocommerce_cart_item_class', 'cart_item', $cart_item, $cart_item_key ) ); ?>">
					<td class="product-name vt-co-name">
						<?php if ( ! function_exists( 'vt_display' ) || vt_display( 'checkout_show_image', true ) ) : ?>
							<span class="vt-co-thumb"><?php echo wp_kses_post( $_product->get_image( 'woocommerce_gallery_thumbnail' ) ); ?></span>
						<?php endif; ?>
						<span class="vt-co-info">
							<span class="vt-co-title"><?php echo wp_kses_post( $vt_name ); ?></span>
							<?php if ( $vt_sku && ( ! function_exists( 'vt_display' ) || vt_display( 'checkout_show_sku', true ) ) ) : ?>
								<span class="vt-co-sku"><?php esc_html_e( 'SKU', 'velocity-theme' ); ?>: <?php echo esc_html( $vt_sku ); ?></span>
							<?php endif; ?>
							<?php echo wc_get_formatted_cart_item_data( $cart_item ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
							<?php if ( ! function_exists( 'vt_display' ) || vt_display( 'checkout_show_qty', true ) ) : ?>
							<span class="vt-co-qtyrow">
								<?php if ( $_product->is_sold_individually() ) : ?>
									<span class="vt-co-qty-fixed"><?php echo esc_html( sprintf( /* translators: %d: adet */ __( 'Adet: %d', 'velocity-theme' ), $vt_qty ) ); ?></span>
								<?php else : $vt_step = function_exists( 'vst_min_qty' ) ? max( 1, (int) vst_min_qty( $_product->get_id() ) ) : 1; ?>
									<span class="vt-co-qtybox">
										<button type="button" class="vt-co-minus" tabindex="-1" aria-label="<?php esc_attr_e( 'Decrease quantity', 'velocity-theme' ); ?>">&minus;</button>
										<input type="number" class="vt-co-qty" min="<?php echo esc_attr( $vt_step ); ?>" step="<?php echo esc_attr( $vt_step ); ?>" data-step="<?php echo esc_attr( $vt_step ); ?>" value="<?php echo esc_attr( $vt_qty ); ?>" data-key="<?php echo esc_attr( $cart_item_key ); ?>" inputmode="numeric" aria-label="<?php esc_attr_e( 'Quantity', 'velocity-theme' ); ?>" />
										<button type="button" class="vt-co-plus" tabindex="-1" aria-label="<?php esc_attr_e( 'Increase quantity', 'velocity-theme' ); ?>">+</button>
									</span>
								<?php endif; ?>
							</span>
							<?php else : ?>
								<span class="vt-co-qty-fixed"><?php echo esc_html( sprintf( /* translators: %d: adet */ __( 'Adet: %d', 'velocity-theme' ), $vt_qty ) ); ?></span>
							<?php endif; ?>
						</span>
					</td>
					<td class="product-total">
						<?php echo apply_filters( 'woocommerce_cart_item_subtotal', WC()->cart->get_product_subtotal( $_product, $cart_item['quantity'] ), $cart_item, $cart_item_key ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
					</td>
				</tr>
				<?php
			}
		}

		do_action( 'woocommerce_review_order_after_cart_contents' );
		?>
	</tbody>
	<tfoot>

		<tr class="cart-subtotal">
			<th><?php esc_html_e( 'Subtotal', 'woocommerce' ); ?></th>
			<td><?php wc_cart_totals_subtotal_html(); ?></td>
		</tr>

		<?php foreach ( WC()->cart->get_coupons() as $code => $coupon ) : ?>
			<tr class="cart-discount coupon-<?php echo esc_attr( sanitize_title( $code ) ); ?>">
				<th><?php wc_cart_totals_coupon_label( $coupon ); ?></th>
				<td><?php wc_cart_totals_coupon_html( $coupon ); ?></td>
			</tr>
		<?php endforeach; ?>

		<?php if ( WC()->cart->needs_shipping() && WC()->cart->show_shipping() ) : ?>

			<?php do_action( 'woocommerce_review_order_before_shipping' ); ?>

			<?php wc_cart_totals_shipping_html(); ?>

			<?php do_action( 'woocommerce_review_order_after_shipping' ); ?>

		<?php endif; ?>

		<?php foreach ( WC()->cart->get_fees() as $fee ) : ?>
			<tr class="fee">
				<th><?php echo esc_html( $fee->name ); ?></th>
				<td><?php wc_cart_totals_fee_html( $fee ); ?></td>
			</tr>
		<?php endforeach; ?>

		<?php // KDV satırları: KDV-hariç modda çekirdek burada gösterir; KDV-dahil modda eklenti (VST_Checkout::itemized_tax_rows) woocommerce_review_order_before_order_total hook'uyla ekler (tema-bağımsız). ?>
		<?php if ( wc_tax_enabled() && ! WC()->cart->display_prices_including_tax() ) : ?>
			<?php if ( 'itemized' === get_option( 'woocommerce_tax_total_display' ) ) : ?>
				<?php foreach ( WC()->cart->get_tax_totals() as $code => $tax ) : // phpcs:ignore WordPress.WhiteSpace.ControlStructureSpacing ?>
					<tr class="tax-rate tax-rate-<?php echo esc_attr( sanitize_title( $code ) ); ?>">
						<th><?php echo esc_html( $tax->label ); ?></th>
						<td><?php echo wp_kses_post( $tax->formatted_amount ); ?></td>
					</tr>
				<?php endforeach; ?>
			<?php else : ?>
				<tr class="tax-total">
					<th><?php echo esc_html( WC()->countries->tax_or_vat() ); ?></th>
					<td><?php wc_cart_totals_taxes_total_html(); ?></td>
				</tr>
			<?php endif; ?>
		<?php endif; ?>

		<?php do_action( 'woocommerce_review_order_before_order_total' ); ?>

		<tr class="order-total">
			<th><?php esc_html_e( 'Total', 'woocommerce' ); ?></th>
			<td><?php wc_cart_totals_order_total_html(); ?></td>
		</tr>

		<?php do_action( 'woocommerce_review_order_after_order_total' ); ?>

	</tfoot>
</table>
