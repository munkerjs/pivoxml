<?php
/**
 * Hesap / favoriler / sepet ikonları. Sayılar istemcide doldurulur (önbellek dostu).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<nav class="pm-hdr__acts" aria-label="Hesap ve sepet">
	<?php if ( ! empty( $p['promo']['url'] ) ) : ?>
		<a class="pm-neon" href="<?php echo esc_url( $p['promo']['url'] ); ?>"><span class="pm-neon__ic" aria-hidden="true">%</span><span class="pm-neon__t"><?php echo esc_html( $p['promo']['label'] ? $p['promo']['label'] : 'Kampanyalar' ); ?></span></a>
	<?php endif; ?>
	<a class="pm-hdr__act" href="<?php echo esc_url( $account_url ); ?>"<?php echo $logged_in ? '' : ' data-pm-open="account"'; ?>>
		<?php echo pm_icon( 'user' ); // phpcs:ignore ?>
		<span class="pm-hdr__act-l"><small><?php echo $logged_in ? 'Hesabım' : 'Giriş yap'; ?></small><?php echo $logged_in ? 'Siparişlerim' : 'Üye ol'; ?></span>
	</a>
	<?php if ( $wish_url ) : ?>
		<a class="pm-icon-btn" href="<?php echo esc_url( $wish_url ); ?>" data-pm-open="wishlist" aria-label="Favorilerim">
			<?php echo pm_icon( 'heart' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="wishlist" data-n="0"></span>
		</a>
	<?php endif; ?>
	<a class="pm-hdr__cart" href="<?php echo esc_url( function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '#' ); ?>" data-pm-open="cart" aria-label="Sepetim">
		<span class="pm-hdr__cart-ic"><?php echo pm_icon( 'shopping-bag' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="cart" data-n="0"></span></span>
		<span class="pm-hdr__act-l"><small>Sepetim</small><span data-pm-cart-total></span></span>
	</a>
</nav>
