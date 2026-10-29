<?php
/**
 * Alt çubuk: "Tüm Kategoriler" (1. seviye sunucuda, derin seviyeler JSON'dan) + ana menü.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! $cats && ! $main ) {
	return;
}
?>
<div class="pm-hdr__nav">
	<div class="pm-container pm-hdr__nav-in">
		<?php if ( $cats ) : ?>
			<div class="pm-mega" data-pm-menu="<?php echo esc_url( $cats_json ); ?>">
				<button type="button" class="pm-mega__btn" aria-expanded="false" aria-controls="pm-mega-panel"><?php echo pm_icon( 'menu-2' ); // phpcs:ignore ?><span><?php echo esc_html( $p['cats_label'] ); ?></span><?php echo pm_icon( 'chevron-down', 'pm-ic pm-mega__chev' ); // phpcs:ignore ?></button>
				<div class="pm-mega__panel" id="pm-mega-panel" hidden>
					<ul class="pm-mega__l1">
						<?php foreach ( $cats as $i => $n ) : ?>
							<li><a href="<?php echo esc_url( $n['url'] ); ?>" data-i="<?php echo (int) $i; ?>"<?php echo $n['more'] ? ' class="has-sub"' : ''; ?>><span><?php echo esc_html( $n['title'] ); ?></span><?php echo $n['more'] ? pm_icon( 'chevron-right' ) : ''; // phpcs:ignore ?></a></li>
						<?php endforeach; ?>
					</ul>
					<div class="pm-mega__pane" aria-live="polite"></div>
				</div>
			</div>
		<?php endif; ?>
		<?php include __DIR__ . '/nav-inline.php'; ?>
	</div>
</div>
