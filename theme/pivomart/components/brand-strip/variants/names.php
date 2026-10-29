<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-brands pm-brands--<?php echo esc_attr( $variant ); ?>">
	<?php if ( $p['title'] ) : ?>
		<div class="pm-sec-head"><h2 class="pm-sec-head__t"><?php echo esc_html( $p['title'] ); ?></h2></div>
	<?php endif; ?>
	<ul class="pm-brands__list">
		<?php foreach ( $brands as $b ) : ?>
			<li><a href="<?php echo esc_url( $b['url'] ); ?>" title="<?php echo esc_attr( $b['name'] ); ?>">
				<?php if ( 'logos' === $variant && $b['logo'] ) : ?>
					<?php echo wp_get_attachment_image( $b['logo'], 'medium', false, array( 'loading' => 'lazy', 'alt' => $b['name'], 'sizes' => '140px' ) ); ?>
				<?php else : ?>
					<span><?php echo esc_html( $b['name'] ); ?></span>
				<?php endif; ?>
			</a></li>
		<?php endforeach; ?>
	</ul>
</div>
