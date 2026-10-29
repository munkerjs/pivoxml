<?php
/**
 * Ön sayfa: "home" yuvasındaki düzen; yoksa sayfanın kendi içeriği (Elementor dahil).
 *
 * @package Pivomart
 */

use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

$pm_home = Slots::render( 'home' );
if ( '' === $pm_home ) {
	if ( 'page' === get_option( 'show_on_front' ) ) {
		include __DIR__ . '/page.php';
	} else {
		include __DIR__ . '/index.php';
	}
	return;
}
get_header();
echo '<h1 class="pm-sr">' . esc_html( get_bloginfo( 'name' ) ) . '</h1>';
echo $pm_home; // phpcs:ignore WordPress.Security.EscapeOutput -- bileşenler kendi kaçışını yapar.
get_footer();
