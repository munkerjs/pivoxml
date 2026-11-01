<?php
/**
 * Üst kısım.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;
?><!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>document.documentElement.classList.add('pm-js')</script>
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<a class="pm-skip pm-sr" href="#pm-main"><?php echo esc_html( pm_txt( 'hdr_skip' ) ); ?></a>
<div class="pm-header-sentinel" aria-hidden="true"></div>
<?php
if ( ! pm_is_partial() ) {
	do_action( 'pm_before_header' );
	echo Render::structural( 'announcement-bar' ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
	// Header oluşturucuda etkin header varsa o (masaüstü + mobil üst çubuk); yoksa klasik header.
	$pm_hb = function_exists( 'pm_hb_active' ) ? pm_hb_active() : null;
	echo $pm_hb ? pm_hb_render( $pm_hb, 'd' ) : Render::structural( 'header' ); // phpcs:ignore WordPress.Security.EscapeOutput
	echo Render::structural( 'mobile-chrome', $pm_hb ? array( 'hb' => pm_hb_render( $pm_hb, 'm' ) ) : array() ); // phpcs:ignore WordPress.Security.EscapeOutput
	do_action( 'pm_after_header' );
}
?>
<main id="pm-main" class="pm-main">
