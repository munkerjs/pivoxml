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

// Sürüm style.css'ten OKUNUR, elle yazılmaz: sabit sürüm güncellemede unutulunca varlık URL'leri
// (theme.css?ver=…) değişmez ve tarayıcı yeni temayla ESKİ CSS'i eşleştirir — kritik düzeltmeler
// (ör. sepet perdesi) kullanıcıya hiç ulaşmaz.
define( 'VT_VERSION', wp_get_theme( get_template() )->get( 'Version' ) ? wp_get_theme( get_template() )->get( 'Version' ) : '1.4.0' );
define( 'VT_DIR', get_template_directory() );
define( 'VT_URI', get_template_directory_uri() );

require_once VT_DIR . '/inc/setup.php';
require_once VT_DIR . '/inc/enqueue.php';
require_once VT_DIR . '/inc/config.php';
require_once VT_DIR . '/inc/header.php';
require_once VT_DIR . '/inc/footer.php';
require_once VT_DIR . '/inc/woo.php';
require_once VT_DIR . '/inc/i18n-woo.php';
require_once VT_DIR . '/inc/product.php';
require_once VT_DIR . '/inc/compare.php';
require_once VT_DIR . '/inc/search.php';
require_once VT_DIR . '/inc/filters.php';
require_once VT_DIR . '/inc/wishlist.php';
require_once VT_DIR . '/inc/compat.php';
