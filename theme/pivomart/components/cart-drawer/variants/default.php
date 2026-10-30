<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-cd" id="pm-drawer-cart" aria-hidden="true" aria-label="Sepetim" data-pm-c="cart-drawer" data-pm-eager>
	<div class="pm-drawer__head">
		<span class="pm-drawer__title">Sepetim <span class="pm-cd__n" data-pm-count="cart" data-n="0"></span></span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="Kapat"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-cd__fs" hidden><span class="pm-cd__fs-t"></span><span class="pm-fsbar__bar"><i></i></span></div>
	<div class="pm-drawer__body">
		<div class="pm-cd__empty" hidden>
			<?php echo pm_icon( 'shopping-bag', 'pm-ic pm-cd__empty-ic' ); // phpcs:ignore ?>
			<p>Sepetiniz şu an boş.</p>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $shop_url ); ?>">Alışverişe başla</a>
		</div>
		<ul class="pm-cd__items" aria-live="polite"></ul>
		<div class="pm-cd__sug" hidden>
			<p class="pm-cd__sug-t">Bununla birlikte alınanlar</p>
			<ul class="pm-cd__sug-l"></ul>
		</div>
	</div>
	<div class="pm-drawer__foot pm-cd__foot" hidden>
		<div class="pm-cd__row"><span>Ara toplam</span><strong class="pm-cd__sub"></strong></div>
		<?php if ( $ship_note ) : ?>
			<p class="pm-cd__ship" data-default="<?php echo esc_attr( $ship_note ); ?>"><?php echo esc_html( $ship_note ); ?></p>
		<?php endif; ?>
		<div class="pm-cd__btns">
			<a class="pm-btn" href="<?php echo esc_url( $cart_url ); ?>">Sepete git</a>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $checkout_url ); ?>">Ödemeye geç</a>
		</div>
	</div>
</aside>
