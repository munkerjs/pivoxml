<?php
/**
 * Görsel banner (bileşen varyantı değil; görsel yüklendiğinde render.php seçer).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
$pm_tag  = $url ? 'a' : 'div';
$pm_mob  = (int) $p['image_mobile'];
$pm_desk = (int) $p['image'];
$pm_attr = array(
	'class'    => 'pm-promo__full',
	'alt'      => $title,
	'loading'  => 'lazy',
	'decoding' => 'async',
	'sizes'    => '(min-width: 1600px) 1560px, 100vw',
	'style'    => pm_img_ratio_style( $pm_desk ), // Kesin oran: yer tutucu yüklenince kayma olmaz.
);
if ( $lcp ) {
	$pm_attr = pm_img_priority( $pm_attr, true ); // Büyük banner: sayfanın en önemli görseli.
}
?>
<<?php echo $pm_tag; ?> class="pm-promo pm-promo--image"<?php echo $url ? ' href="' . esc_url( $url ) . '"' : ''; ?>>
	<picture>
		<?php if ( $pm_mob ) : ?>
			<source media="(max-width: 767.98px)" srcset="<?php echo esc_attr( (string) wp_get_attachment_image_srcset( $pm_mob, 'large' ) ?: (string) wp_get_attachment_image_url( $pm_mob, 'large' ) ); ?>" sizes="100vw">
		<?php endif; ?>
		<?php echo wp_get_attachment_image( $pm_desk, 'full', false, $pm_attr ); ?>
	</picture>
</<?php echo $pm_tag; ?>>
