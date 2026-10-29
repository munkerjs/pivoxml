<?php
/**
 * Sosyal bağlantılar.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_social = array_filter( (array) $p['social'], static fn( $s ) => ! empty( $s['url']['url'] ) );
if ( ! $pm_social ) {
	return;
}
$pm_names = array( 'brand-instagram' => 'Instagram', 'brand-facebook' => 'Facebook', 'brand-youtube' => 'YouTube', 'brand-x' => 'X', 'brand-linkedin' => 'LinkedIn', 'brand-whatsapp' => 'WhatsApp' );
?>
<ul class="pm-ftr__social">
	<?php foreach ( $pm_social as $s ) : ?>
		<li><a href="<?php echo esc_url( $s['url']['url'] ); ?>" target="_blank" rel="noopener" aria-label="<?php echo esc_attr( $pm_names[ $s['icon'] ] ?? $s['icon'] ); ?>"><?php echo pm_icon( $s['icon'] ); // phpcs:ignore ?></a></li>
	<?php endforeach; ?>
</ul>
