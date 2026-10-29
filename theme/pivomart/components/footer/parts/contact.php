<?php
/**
 * İşletme iletişim bilgileri (mağaza bilgilerinden; eksik satır basılmaz — uydurma yok).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! $f['unvan'] && ! $f['adres'] && ! $f['telefon'] && ! $f['eposta'] ) {
	return;
}
?>
<ul class="pm-ftr__contact">
	<?php if ( $f['adres'] ) : ?>
		<li><?php echo pm_icon( 'map-pin' ); // phpcs:ignore ?><span><?php echo esc_html( $f['adres'] ); ?></span></li>
	<?php endif; ?>
	<?php if ( $f['telefon'] ) : ?>
		<li><?php echo pm_icon( 'phone' ); // phpcs:ignore ?><a href="<?php echo esc_url( 'tel:' . preg_replace( '/[^0-9+]/', '', (string) $f['telefon'] ) ); ?>"><?php echo esc_html( $f['telefon'] ); ?></a></li>
	<?php endif; ?>
	<?php if ( $f['eposta'] && is_email( $f['eposta'] ) ) : ?>
		<li><?php echo pm_icon( 'mail' ); // phpcs:ignore ?><a href="<?php echo esc_url( 'mailto:' . $f['eposta'] ); ?>"><?php echo esc_html( $f['eposta'] ); ?></a></li>
	<?php endif; ?>
</ul>
