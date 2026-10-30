<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-cd" id="pm-drawer-cart" aria-hidden="true" aria-label="<?php echo esc_attr( pm_txt( 'drawer_title' ) ); ?>" data-pm-c="cart-drawer" data-pm-eager>
	<div class="pm-drawer__head">
		<span class="pm-drawer__title"><?php echo esc_html( pm_txt( 'drawer_title' ) ); ?> <span class="pm-cd__n" data-pm-count="cart" data-n="0"></span></span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="<?php echo esc_attr( pm_txt( 'drawer_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-cd__fs" hidden><span class="pm-cd__fs-t"></span><span class="pm-fsbar__bar"><i></i></span></div>
	<div class="pm-drawer__body">
		<div class="pm-cd__empty" hidden>
			<?php echo pm_icon( 'shopping-bag', 'pm-ic pm-cd__empty-ic' ); // phpcs:ignore ?>
			<?php if ( '' !== pm_txt( 'drawer_empty' ) ) : ?><p><?php echo esc_html( pm_txt( 'drawer_empty' ) ); ?></p><?php endif; ?>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $shop_url ); ?>"><?php echo esc_html( pm_txt( 'drawer_start' ) ); ?></a>
		</div>
		<ul class="pm-cd__items" aria-live="polite"></ul>
		<div class="pm-cd__sug" hidden>
			<p class="pm-cd__sug-t"><?php echo esc_html( pm_txt( 'drawer_sug_title' ) ); ?></p>
			<ul class="pm-cd__sug-l"></ul>
		</div>
	</div>
	<div class="pm-drawer__foot pm-cd__foot" hidden>
		<div class="pm-cd__row"><span><?php echo esc_html( pm_txt( 'drawer_subtotal' ) ); ?></span><strong class="pm-cd__sub"></strong></div>
		<?php if ( '' !== pm_txt( 'cart_empty_all' ) ) : ?>
			<button type="button" class="pm-cd__clear" data-pm-confirm="<?php echo esc_attr( pm_txt( 'cart_empty_confirm' ) ); ?>"><?php echo pm_icon( 'trash' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'cart_empty_all' ) ); ?></button>
		<?php endif; ?>
		<?php if ( $ship_note ) : ?>
			<p class="pm-cd__ship" data-default="<?php echo esc_attr( $ship_note ); ?>"><?php echo esc_html( $ship_note ); ?></p>
		<?php endif; ?>
		<div class="pm-cd__btns">
			<a class="pm-btn" href="<?php echo esc_url( $cart_url ); ?>"><?php echo esc_html( pm_txt( 'drawer_go_cart' ) ); ?></a>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $checkout_url ); ?>"><?php echo esc_html( pm_txt( 'drawer_go_checkout' ) ); ?></a>
		</div>
	</div>
</aside>
