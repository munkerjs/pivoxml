<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-ann pm-ann--<?php echo esc_attr( $variant ); ?>"<?php echo $personal ? ' data-pm-c="announcement-bar" data-pm-eager' : ''; ?>>
	<div class="pm-container pm-ann__in">
		<?php echo pm_icon( 'truck-delivery', 'pm-ic pm-ann__ic' ); // phpcs:ignore ?>
		<?php if ( $link['url'] ) : ?>
			<a class="pm-ann__t" href="<?php echo esc_url( $link['url'] ); ?>"<?php echo $link['new_tab'] ? ' target="_blank" rel="noopener"' : ''; ?>><?php echo esc_html( $text ); ?></a>
		<?php else : ?>
			<span class="pm-ann__t"><?php echo esc_html( $text ); ?></span>
		<?php endif; ?>
	</div>
</div>
