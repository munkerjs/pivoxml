<?php
/**
 * Yükleme sırası: önce saf çekirdek (inc/core, WordPress'siz test edilir), sonra WordPress bağlantıları.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

foreach ( array( 'data', 'platform', 'offers', 'settings', 'i18n', 'content', 'package', 'ads' ) as $pa_f ) {
	require_once PA_DIR . '/inc/core/' . $pa_f . '.php';
}

foreach ( array( 'options', 'texts', 'setup', 'icons', 'assets', 'woo', 'product', 'template-tags', 'catalog', 'home', 'seo', 'maintenance', 'package', 'shortcodes', 'migrate', 'ads', 'head' ) as $pa_f ) {
	require_once PA_DIR . '/inc/' . $pa_f . '.php';
}

if ( is_admin() ) {
	require_once PA_DIR . '/inc/admin.php';
}
