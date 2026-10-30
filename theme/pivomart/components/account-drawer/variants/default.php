<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-ad" id="pm-drawer-account" aria-hidden="true" aria-label="Giriş yap" data-pm-c="account-drawer" data-pm-eager>
	<div class="pm-drawer__head">
		<span class="pm-drawer__title">Hesabım</span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="Kapat"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-drawer__body">
		<div class="pm-ad__intro">
			<?php echo pm_icon( 'user', 'pm-ic pm-ad__ic' ); // phpcs:ignore ?>
			<p>Siparişlerini takip etmek ve daha hızlı alışveriş yapmak için giriş yap.</p>
		</div>
		<div class="pm-ad__form" aria-live="polite">
			<?php // JS yoksa ya da form yüklenemezse sayfa bağlantıları. ?>
			<div class="pm-ad__fallback">
				<a class="pm-btn pm-btn--primary pm-btn--block" href="<?php echo esc_url( $account_url ); ?>">Giriş yap</a>
				<?php if ( $can_register ) : ?>
					<a class="pm-btn pm-btn--block" href="<?php echo esc_url( $register_url ); ?>">Üye ol</a>
				<?php endif; ?>
			</div>
		</div>
	</div>
</aside>
