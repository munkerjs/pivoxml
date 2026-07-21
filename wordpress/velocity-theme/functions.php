<?php
/**
 * Velocity Storefront teması — yükleyici.
 *
 * Tasarım kararı: WooCommerce ŞABLONLARI OVERRIDE EDİLMEZ. `add_theme_support('woocommerce')` ile
 * WooCommerce kendi şablonlarını render eder; biz yalnız sarmalayıcı markup + stil veririz.
 * Böylece WP/WC güncellemelerinde bakım yükü minimumda kalır.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'VT_VERSION', '1.0.0' );
define( 'VT_DIR', get_template_directory() );
define( 'VT_URI', get_template_directory_uri() );

require_once VT_DIR . '/inc/setup.php';
require_once VT_DIR . '/inc/enqueue.php';
require_once VT_DIR . '/inc/config.php';
require_once VT_DIR . '/inc/header.php';
require_once VT_DIR . '/inc/footer.php';
require_once VT_DIR . '/inc/woo.php';
