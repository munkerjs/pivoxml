<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-wd" id="pm-drawer-wishlist" aria-hidden="true" aria-label="Favorilerim" data-pm-c="wishlist-drawer" data-pm-eager data-api="<?php echo esc_url( $api ); ?>">
	<div class="pm-drawer__head">
		<span class="pm-drawer__title">Favorilerim <span class="pm-cd__n" data-pm-count="wishlist" data-n="0"></span></span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="Kapat"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-drawer__body">
		<div class="pm-wd__empty" hidden>
			<?php echo pm_icon( 'heart', 'pm-ic pm-cd__empty-ic' ); // phpcs:ignore ?>
			<p>Henüz favori ürünün yok. Beğendiğin ürünlerdeki kalbe dokunarak buraya ekleyebilirsin.</p>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $shop_url ); ?>">Ürünlere göz at</a>
		</div>
		<ul class="pm-wd__list" aria-live="polite"></ul>
	</div>
	<?php if ( $page_url ) : ?>
		<div class="pm-drawer__foot pm-wd__foot" hidden>
			<a class="pm-btn pm-btn--block" href="<?php echo esc_url( $page_url ); ?>">Tümünü gör</a>
		</div>
	<?php endif; ?>
</aside>
