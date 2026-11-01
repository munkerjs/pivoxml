<?php
/**
 * Hesap / favoriler / sepet ikonları. Sayılar istemcide doldurulur (önbellek dostu).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<nav class="pm-hdr__acts" aria-label="<?php echo esc_attr( pm_txt( 'hdr_acts_aria' ) ); ?>">
	<?php if ( ! empty( $p['promo']['url'] ) ) : ?>
		<a class="pm-neon" href="<?php echo esc_url( $p['promo']['url'] ); ?>"><span class="pm-neon__ic" aria-hidden="true">%</span><span class="pm-neon__t"><?php echo esc_html( $p['promo']['label'] ? $p['promo']['label'] : pm_txt( 'hdr_promo' ) ); ?></span></a>
	<?php endif; ?>
	<?php if ( ! empty( $acc_menu ) ) : ?>
		<?php
		$pm_acc_ic = array( 'dashboard' => 'home', 'orders' => 'package', 'downloads' => 'package-export', 'edit-address' => 'map-pin', 'edit-account' => 'user', 'payment-methods' => 'credit-card', 'pm-wishlist' => 'heart', 'gizlilik' => 'lock', 'customer-logout' => 'logout' );
		?>
		<div class="pm-accdd">
			<a class="pm-hdr__act pm-accdd__btn" href="<?php echo esc_url( $account_url ); ?>" aria-haspopup="true" aria-expanded="false" aria-controls="pm-accdd-panel">
				<?php echo pm_icon( 'user' ); // phpcs:ignore ?>
				<span class="pm-hdr__act-l"><small><?php echo esc_html( pm_txt( 'hdr_acc_small_in' ) ); ?></small><?php echo esc_html( pm_txt( 'hdr_acc_in' ) ); ?></span>
				<?php echo pm_icon( 'chevron-down', 'pm-ic pm-accdd__chev' ); // phpcs:ignore ?>
			</a>
			<div class="pm-accdd__panel" id="pm-accdd-panel" hidden>
				<ul class="pm-accdd__list" aria-label="<?php echo esc_attr( pm_txt( 'hdr_acc_menu_aria' ) ); ?>">
					<?php foreach ( $acc_menu as $pm_ep => $pm_label ) : ?>
						<li class="pm-accdd__i pm-accdd__i--<?php echo esc_attr( $pm_ep ); ?>"><a href="<?php echo esc_url( wc_get_account_endpoint_url( $pm_ep ) ); ?>"><?php echo pm_icon( $pm_acc_ic[ $pm_ep ] ?? 'chevron-right' ); // phpcs:ignore ?><span><?php echo esc_html( wp_strip_all_tags( (string) $pm_label ) ); ?></span></a></li>
					<?php endforeach; ?>
				</ul>
			</div>
		</div>
	<?php else : ?>
		<a class="pm-hdr__act" href="<?php echo esc_url( $account_url ); ?>"<?php echo $logged_in ? '' : ' data-pm-open="account"'; ?>>
			<?php echo pm_icon( 'user' ); // phpcs:ignore ?>
			<span class="pm-hdr__act-l"><small><?php echo esc_html( pm_txt( $logged_in ? 'hdr_acc_small_in' : 'hdr_acc_small_out' ) ); ?></small><?php echo esc_html( pm_txt( $logged_in ? 'hdr_acc_in' : 'hdr_acc_out' ) ); ?></span>
		</a>
	<?php endif; ?>
	<?php if ( $wish_url ) : ?>
		<a class="pm-icon-btn" href="<?php echo esc_url( $wish_url ); ?>" data-pm-open="wishlist" aria-label="<?php echo esc_attr( pm_txt( 'hdr_wish_aria' ) ); ?>">
			<?php echo pm_icon( 'heart' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="wishlist" data-n="0"></span>
		</a>
	<?php endif; ?>
	<?php if ( function_exists( 'pm_compare_on' ) && pm_compare_on() ) : ?>
		<a class="pm-icon-btn" href="<?php echo esc_url( pm_compare_url() ); ?>" data-pm-open="compare" aria-label="<?php echo esc_attr( pm_txt( 'cmp_title' ) ); ?>">
			<?php echo pm_icon( 'git-compare' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="compare" data-n="0"></span>
		</a>
	<?php endif; ?>
	<a class="pm-hdr__cart" href="<?php echo esc_url( function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '#' ); ?>" data-pm-open="cart" aria-label="<?php echo esc_attr( pm_txt( 'hdr_cart_aria' ) ); ?>">
		<span class="pm-hdr__cart-ic"><?php echo pm_icon( 'shopping-bag' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="cart" data-n="0"></span></span>
		<span class="pm-hdr__act-l"><small><?php echo esc_html( pm_txt( 'hdr_cart' ) ); ?></small><span data-pm-cart-total></span></span>
	</a>
</nav>
