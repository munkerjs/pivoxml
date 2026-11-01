<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<ul class="pm-tb pm-tb--<?php echo esc_attr( $variant ); ?>">
	<?php foreach ( $items as $it ) : ?>
		<li><span class="pm-tb__ic"><?php echo pm_icon( $it['icon'] ); // phpcs:ignore ?></span><div><b><?php echo esc_html( $it['title'] ); ?></b><?php if ( $it['text'] ) : ?><small><?php echo esc_html( $it['text'] ); ?></small><?php endif; ?></div></li>
	<?php endforeach; ?>
</ul>
