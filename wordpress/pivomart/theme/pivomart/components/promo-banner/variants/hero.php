<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
$pm_tag = $url ? 'a' : 'div';
?>
<<?php echo $pm_tag; ?> class="pm-promo pm-promo--<?php echo esc_attr( $variant ); ?> pm-promo--<?php echo esc_attr( $p['theme'] ); ?>"<?php echo $url ? ' href="' . esc_url( $url ) . '"' : ''; ?><?php echo $p['bg'] ? ' style="--promo-bg:' . esc_attr( $p['bg'] ) . '"' : ''; ?>>
	<div class="pm-promo__txt">
		<?php if ( $eyebrow ) : ?><span class="pm-promo__eb"><?php echo esc_html( $eyebrow ); ?></span><?php endif; ?>
		<<?php echo $lcp ? 'h2' : 'h3'; ?> class="pm-promo__t"><?php echo esc_html( $title ); ?></<?php echo $lcp ? 'h2' : 'h3'; ?>>
		<?php if ( $text ) : ?><p class="pm-promo__d"><?php echo esc_html( $text ); ?></p><?php endif; ?>
		<?php if ( $p['button'] && $url ) : ?><span class="pm-promo__b"><?php echo esc_html( $p['button'] ); ?><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?></span><?php endif; ?>
	</div>
	<?php if ( $imgs ) : ?>
		<div class="pm-promo__imgs pm-promo__imgs--<?php echo count( $imgs ); ?>" aria-hidden="true">
			<?php foreach ( $imgs as $i => $im ) : ?>
				<span class="pm-promo__img"><?php echo wp_get_attachment_image( $im['id'], PM_IMG, false, $lcp && 0 === $i ? pm_img_priority( array( 'alt' => '', 'sizes' => '(min-width: 1024px) 220px, 30vw' ), true ) : array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 1024px) 220px, 30vw' ) ); ?></span>
			<?php endforeach; ?>
		</div>
	<?php endif; ?>
</<?php echo $pm_tag; ?>>
