<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! $props['image'] && ! $props['title'] ) {
	return;
}
?>
<div class="pm-it pm-it--<?php echo esc_attr( $variant ); ?>">
	<?php if ( $props['image'] ) : ?>
		<div class="pm-it__img"><?php echo wp_get_attachment_image( $props['image'], 'large', false, array( 'loading' => 'lazy', 'alt' => $props['title'] ) ); ?></div>
	<?php endif; ?>
	<div class="pm-it__txt">
		<?php if ( $props['title'] ) : ?><h2><?php echo esc_html( $props['title'] ); ?></h2><?php endif; ?>
		<div class="pm-content"><?php echo wp_kses_post( wpautop( $props['content'] ) ); ?></div>
		<?php if ( $props['button'] && $props['link']['url'] ) : ?><a class="pm-btn pm-btn--primary" href="<?php echo esc_url( $props['link']['url'] ); ?>"><?php echo esc_html( $props['button'] ); ?></a><?php endif; ?>
	</div>
</div>
