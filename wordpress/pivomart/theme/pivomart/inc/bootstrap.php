<?php
/**
 * Dosyaların yüklenmesi ve kancaların kaydı.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

foreach ( array( 'Schema', 'Cache', 'Registry', 'Layout', 'Settings', 'Tokens', 'Facts', 'Icons', 'Menu', 'Assets', 'Render', 'Badges', 'Pricing', 'Alternatives', 'Cutoff', 'Slots', 'Relations', 'Related', 'Videos', 'CampaignRules', 'Newsletter', 'ContentClean', 'WebPush', 'PopupRules', 'Qty', 'Maps', 'HeaderBuilder', 'Package', 'Seo', 'Provinces', 'Delivery', 'SummaryOrder', 'SettingGroups', 'CategoryShowcase', 'ColorVariants', 'CartSuggest', 'Bulk' ) as $pm_class ) {
	require_once PM_DIR . '/inc/core/' . $pm_class . '.php';
}
require_once PM_DIR . '/inc/core/template-tags.php';
require_once PM_DIR . '/inc/texts.php';
require_once PM_DIR . '/inc/setup.php';
require_once PM_DIR . '/inc/migrate.php';
require_once PM_DIR . '/inc/push.php';
require_once PM_DIR . '/inc/blog.php';
require_once PM_DIR . '/inc/demos.php';
require_once PM_DIR . '/inc/perf.php';
require_once PM_DIR . '/inc/custom-code.php';
require_once PM_DIR . '/inc/maintenance.php';
require_once PM_DIR . '/inc/header-builder.php';
require_once PM_DIR . '/inc/seo.php';
require_once PM_DIR . '/inc/package.php';

if ( class_exists( 'WooCommerce' ) || defined( 'WC_PLUGIN_FILE' ) ) {
	require_once PM_DIR . '/inc/woo/setup.php';
	require_once PM_DIR . '/inc/woo/loop.php';
	require_once PM_DIR . '/inc/woo/sources.php';
	require_once PM_DIR . '/inc/woo/filters.php';
	require_once PM_DIR . '/inc/woo/lists.php';
	require_once PM_DIR . '/inc/woo/campaigns.php';
	require_once PM_DIR . '/inc/woo/tracking.php';
	require_once PM_DIR . '/inc/woo/ajax.php';
	require_once PM_DIR . '/inc/woo/store-api.php';
	require_once PM_DIR . '/inc/woo/insights.php';
	require_once PM_DIR . '/inc/woo/color-variants.php';
	require_once PM_DIR . '/inc/woo/stock-alerts.php';
	require_once PM_DIR . '/inc/woo/newsletter.php';
	require_once PM_DIR . '/inc/woo/popups.php';
	require_once PM_DIR . '/inc/woo/privacy.php';
	require_once PM_DIR . '/inc/woo/single.php';
	require_once PM_DIR . '/inc/woo/delivery.php';
	require_once PM_DIR . '/inc/woo/relations.php';
	require_once PM_DIR . '/inc/woo/cart.php';
	require_once PM_DIR . '/inc/woo/shopmode.php';
	require_once PM_DIR . '/inc/woo/compare.php';
	require_once PM_DIR . '/inc/woo/popularity.php';
	require_once PM_DIR . '/inc/woo/auth.php';
	require_once PM_DIR . '/inc/woo/google-login.php';
	require_once PM_DIR . '/inc/woo/bacs.php';
	require_once PM_DIR . '/inc/rest.php';
}
foreach ( glob( PM_DIR . '/inc/compat/*.php' ) as $pm_compat ) {
	require_once $pm_compat;
}

\Pivomart\Cache::hooks();
\Pivomart\Facts::hooks();
\Pivomart\Slots::hooks();
if ( defined( 'WP_CLI' ) && WP_CLI ) {
	require_once PM_DIR . '/inc/cli.php';
}
if ( is_admin() ) {
	require_once PM_DIR . '/inc/admin/settings.php';
	require_once PM_DIR . '/inc/admin/panel.php';
	require_once PM_DIR . '/inc/admin/demos.php';
	require_once PM_DIR . '/inc/admin/texts.php';
	require_once PM_DIR . '/inc/admin/header-builder.php';
}
