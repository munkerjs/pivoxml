<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<aside class="pm-drawer pm-drawer--right pm-wd pm-cmpd" id="pm-drawer-compare" aria-hidden="true" aria-label="<?php echo esc_attr( pm_txt( 'cmp_title' ) ); ?>" data-pm-c="compare" data-pm-eager data-api="<?php echo esc_url( $api ); ?>" data-page="<?php echo esc_url( $page ); ?>" data-max="<?php echo (int) $max; ?>">
	<div class="pm-drawer__head">
		<span class="pm-drawer__title"><?php echo esc_html( pm_txt( 'cmp_title' ) ); ?> <span class="pm-cd__n" data-pm-count="compare" data-n="0"></span></span>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="<?php echo esc_attr( pm_txt( 'drawer_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-drawer__body">
		<div class="pm-wd__empty" hidden>
			<?php echo pm_icon( 'git-compare', 'pm-ic pm-cd__empty-ic' ); // phpcs:ignore ?>
			<p><?php echo esc_html( pm_txt( 'cmp_empty' ) ); ?></p>
		</div>
		<p class="pm-cmpd__hint"><?php echo esc_html( pm_txt( 'cmp_hint', array( 'adet' => (int) $max ) ) ); ?></p>
		<ul class="pm-wd__list" aria-live="polite"></ul>
	</div>
	<div class="pm-drawer__foot pm-cmpd__foot" hidden>
		<a class="pm-btn pm-btn--primary pm-btn--block" href="<?php echo esc_url( $page ); ?>" data-pm-cmp-go><?php echo pm_icon( 'git-compare' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'cmp_all' ) ); ?></a>
		<button type="button" class="pm-btn pm-btn--block pm-btn--ghost" data-pm-cmp-clear><?php echo esc_html( pm_txt( 'cmp_clear' ) ); ?></button>
	</div>
</aside>
