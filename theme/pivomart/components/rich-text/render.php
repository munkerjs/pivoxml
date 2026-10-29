<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! $props['title'] && ! $props['content'] ) {
	return;
}
?>
<div class="pm-rt<?php echo 'boxed' === $variant ? ' pm-rt--boxed' : ''; ?>">
	<?php if ( $props['title'] ) : ?><h2 class="pm-sec-head__t"><?php echo esc_html( $props['title'] ); ?></h2><?php endif; ?>
	<div class="pm-content"><?php echo wp_kses_post( wpautop( $props['content'] ) ); ?></div>
</div>
