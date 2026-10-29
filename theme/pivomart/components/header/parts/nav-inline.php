<?php
/**
 * Yatay ana menü (2 seviye, açılır).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! $main ) {
	return;
}
?>
<ul class="pm-menu">
	<?php foreach ( $main as $n ) : ?>
		<li class="<?php echo $n['children'] ? 'has-sub' : ''; ?>">
			<a href="<?php echo esc_url( $n['url'] ); ?>"><?php echo esc_html( $n['title'] ); ?><?php echo $n['children'] ? pm_icon( 'chevron-down' ) : ''; // phpcs:ignore ?></a>
			<?php if ( $n['children'] ) : ?>
				<ul class="pm-menu__sub">
					<?php foreach ( $n['children'] as $c ) : ?>
						<li><a href="<?php echo esc_url( $c['url'] ); ?>"><?php echo esc_html( $c['title'] ); ?></a></li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		</li>
	<?php endforeach; ?>
</ul>
