<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_tag = $p['link']['url'] ? 'a' : 'div';
?>
<<?php echo $pm_tag; // phpcs:ignore ?> class="pm-banner pm-banner--<?php echo esc_attr( $variant ); ?> pm-bgc-<?php echo esc_attr( $p['bg'] ); ?>"<?php echo $p['link']['url'] ? ' href="' . esc_url( $p['link']['url'] ) . '"' . ( $p['link']['new_tab'] ? ' target="_blank" rel="noopener"' : '' ) : ''; // phpcs:ignore ?>>
	<?php if ( $p['image'] ) : ?>
		<?php echo wp_get_attachment_image( $p['image'], 'large', false, array( 'class' => 'pm-banner__img', 'loading' => 'lazy', 'decoding' => 'async', 'alt' => $p['title'] ?: '', 'sizes' => '(min-width:1024px) 33vw, 100vw' ) ); ?>
	<?php endif; ?>
	<?php if ( 'minimal' !== $variant && ( $p['title'] || $p['text'] || $p['button'] ) ) : ?>
		<span class="pm-banner__txt">
			<?php if ( $p['title'] ) : ?><span class="pm-banner__t"><?php echo esc_html( $p['title'] ); ?></span><?php endif; ?>
			<?php if ( $p['text'] ) : ?><span class="pm-banner__d"><?php echo esc_html( $p['text'] ); ?></span><?php endif; ?>
			<?php if ( $p['button'] ) : ?><span class="pm-banner__b"><?php echo esc_html( $p['button'] ); ?><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?></span><?php endif; ?>
		</span>
	<?php endif; ?>
</<?php echo $pm_tag; // phpcs:ignore ?>>
