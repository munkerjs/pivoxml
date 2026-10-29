<?php
/**
 * Dosyaların yüklenmesi ve kancaların kaydı.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

foreach ( array( 'Schema', 'Cache', 'Registry', 'Layout', 'Settings', 'Tokens', 'Facts', 'Icons', 'Menu', 'Assets', 'Render', 'Badges' ) as $pm_class ) {
	require_once PM_DIR . '/inc/core/' . $pm_class . '.php';
}
require_once PM_DIR . '/inc/core/template-tags.php';
require_once PM_DIR . '/inc/setup.php';

if ( class_exists( 'WooCommerce' ) || defined( 'WC_PLUGIN_FILE' ) ) {
	require_once PM_DIR . '/inc/woo/setup.php';
	require_once PM_DIR . '/inc/woo/loop.php';
	require_once PM_DIR . '/inc/woo/filters.php';
	require_once PM_DIR . '/inc/woo/ajax.php';
}
foreach ( glob( PM_DIR . '/inc/compat/*.php' ) as $pm_compat ) {
	require_once $pm_compat;
}

\Pivomart\Cache::hooks();
\Pivomart\Facts::hooks();
