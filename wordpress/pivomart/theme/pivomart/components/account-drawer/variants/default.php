<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-ad" id="pm-drawer-account" aria-hidden="true" aria-label="<?php echo esc_attr( pm_txt( 'acc_login' ) ); ?>" data-pm-c="account-drawer" data-pm-eager>
	<div class="pm-drawer__head">
		<span class="pm-drawer__title"><?php echo esc_html( pm_txt( 'acc_drawer_title' ) ); ?></span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="<?php echo esc_attr( pm_txt( 'drawer_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-drawer__body">
		<div class="pm-ad__intro">
			<?php echo pm_icon( 'user', 'pm-ic pm-ad__ic' ); // phpcs:ignore ?>
			<?php if ( '' !== pm_txt( 'acc_drawer_intro' ) ) : ?><p><?php echo esc_html( pm_txt( 'acc_drawer_intro' ) ); ?></p><?php endif; ?>
		</div>
		<div class="pm-ad__form" aria-live="polite">
			<?php // JS yoksa ya da form yüklenemezse sayfa bağlantıları. ?>
			<div class="pm-ad__fallback">
				<a class="pm-btn pm-btn--primary pm-btn--block" href="<?php echo esc_url( $account_url ); ?>"><?php echo esc_html( pm_txt( 'acc_login' ) ); ?></a>
				<?php if ( $can_register ) : ?>
					<a class="pm-btn pm-btn--block" href="<?php echo esc_url( $register_url ); ?>"><?php echo esc_html( pm_txt( 'acc_register' ) ); ?></a>
				<?php endif; ?>
			</div>
		</div>
	</div>
</aside>
