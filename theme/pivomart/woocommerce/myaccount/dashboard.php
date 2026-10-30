<?php
/**
 * Hesabım → Pano: özet kartları (aktif sipariş, kargoda, favoriler), son siparişler, aktif kampanyalar,
 * son gezilen ürünler. WooCommerce kancaları korunur.
 *
 * @package Pivomart
 * @version 4.4.0
 */

defined( 'ABSPATH' ) || exit;

$pm_uid    = get_current_user_id();
$pm_orders = wc_get_orders( array( 'customer_id' => $pm_uid, 'limit' => 20, 'orderby' => 'date', 'order' => 'DESC' ) );
$pm_active = array_filter( $pm_orders, static fn( $o ) => $o->has_status( array( 'pending', 'on-hold', 'processing', 'vst-production', 'vst-shipped' ) ) );
$pm_ship   = array_filter( $pm_orders, static fn( $o ) => $o->has_status( 'vst-shipped' ) );
$pm_cards  = function_exists( 'pm_campaign_cards' ) ? array_slice( pm_campaign_cards(), 0, 2 ) : array();
$pm_wish   = get_page_by_path( 'wishlist' );
?>
<div class="pm-dash">
	<p class="pm-dash__hi">Merhaba <b><?php echo esc_html( $current_user->first_name ? $current_user->first_name : $current_user->display_name ); ?></b> 👋</p>

	<div class="pm-dash__stats">
		<a class="pm-dash__stat" href="<?php echo esc_url( wc_get_account_endpoint_url( 'orders' ) ); ?>"><span class="pm-dash__ic is-amber"><?php echo pm_icon( 'package' ); // phpcs:ignore ?></span><span><b><?php echo (int) count( $pm_active ); ?></b><small>Aktif sipariş</small></span></a>
		<a class="pm-dash__stat" href="<?php echo esc_url( $pm_ship ? reset( $pm_ship )->get_view_order_url() : wc_get_account_endpoint_url( 'orders' ) ); ?>"><span class="pm-dash__ic is-sky"><?php echo pm_icon( 'truck' ); // phpcs:ignore ?></span><span><b><?php echo (int) count( $pm_ship ); ?></b><small>Kargoda</small></span></a>
		<?php if ( $pm_wish ) : ?>
			<a class="pm-dash__stat" href="<?php echo esc_url( get_permalink( $pm_wish ) ); ?>" data-pm-open="wishlist"><span class="pm-dash__ic is-rose"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?></span><span><b data-pm-count="wishlist" data-n="0">0</b><small>Favori</small></span></a>
		<?php endif; ?>
		<a class="pm-dash__stat" href="<?php echo esc_url( wc_get_account_endpoint_url( 'edit-address' ) ); ?>"><span class="pm-dash__ic is-mint"><?php echo pm_icon( 'map-pin' ); // phpcs:ignore ?></span><span><b>Adreslerim</b><small>Teslimat ve fatura</small></span></a>
	</div>

	<?php if ( $pm_orders ) : ?>
		<section class="pm-dash__sec">
			<div class="pm-dash__h"><h2>Son siparişlerin</h2><a href="<?php echo esc_url( wc_get_account_endpoint_url( 'orders' ) ); ?>">Tümü</a></div>
			<ul class="pm-dash__orders">
				<?php foreach ( array_slice( $pm_orders, 0, 3 ) as $o ) : ?>
					<?php
					$pm_imgs = array();
					foreach ( array_slice( $o->get_items(), 0, 3 ) as $it ) {
						$p = $it instanceof WC_Order_Item_Product ? $it->get_product() : null;
						if ( $p && $p->get_image_id() ) {
							$pm_imgs[] = $p->get_image( PM_IMG, array( 'loading' => 'lazy' ) );
						}
					}
					?>
					<li class="woocommerce-orders-table__row--status-<?php echo esc_attr( $o->get_status() ); ?>">
						<a href="<?php echo esc_url( $o->get_view_order_url() ); ?>">
							<span class="pm-dash__oimg"><?php echo implode( '', $pm_imgs ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
							<span class="pm-dash__oinfo"><b>#<?php echo esc_html( $o->get_order_number() ); ?></b><small><?php echo esc_html( wc_format_datetime( $o->get_date_created() ) ); ?> · <?php echo wp_kses_post( $o->get_formatted_order_total() ); ?></small></span>
							<span class="woocommerce-orders-table__cell-order-status"><?php echo esc_html( wc_get_order_status_name( $o->get_status() ) ); ?></span>
						</a>
					</li>
				<?php endforeach; ?>
			</ul>
		</section>
	<?php else : ?>
		<section class="pm-dash__sec pm-dash__empty"><p>Henüz siparişin yok.</p><a class="pm-btn pm-btn--primary" href="<?php echo esc_url( wc_get_page_permalink( 'shop' ) ); ?>">Alışverişe başla</a></section>
	<?php endif; ?>

	<?php if ( $pm_cards ) : ?>
		<section class="pm-dash__sec">
			<div class="pm-dash__h"><h2>Sana özel kampanyalar</h2><a href="<?php echo esc_url( (string) get_post_type_archive_link( 'pm_campaign' ) ); ?>">Tüm kampanyalar</a></div>
			<div class="pm-dash__camps">
				<?php foreach ( $pm_cards as $c ) : ?>
					<a class="pm-dash__camp pm-dash__camp--<?php echo esc_attr( $c['tone'] ); ?>" href="<?php echo esc_url( $c['url'] ); ?>"><b><?php echo esc_html( $c['title'] ); ?></b><?php if ( $c['until'] ) : ?><small><?php echo esc_html( $c['until'] ); ?> tarihine kadar</small><?php endif; ?></a>
				<?php endforeach; ?>
			</div>
		</section>
	<?php endif; ?>

	<section class="pm-dash__sec pm-pd__recent" data-pm-c="recent" data-pm-eager data-current="0" data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>" hidden>
		<div class="pm-dash__h"><h2>Son gezdiğin ürünler</h2></div>
		<div class="pm-rail" data-pm-c="rail"><ul class="products pm-rail__track"></ul></div>
	</section>

	<?php
	do_action( 'woocommerce_account_dashboard' );
	do_action( 'woocommerce_before_my_account' ); // phpcs:ignore WooCommerce.Commenting.CommentHooks.MissingHookComment -- eski kanca, Woo şablonuyla aynı.
	do_action( 'woocommerce_after_my_account' ); // phpcs:ignore WooCommerce.Commenting.CommentHooks.MissingHookComment
	?>
</div>
