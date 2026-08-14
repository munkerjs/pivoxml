<?php
/**
 * Plugin Name:       Velocity Storefront
 * Plugin URI:        https://velocity.local
 * Description:        Velocity SaaS companion eklentisi — niş WooCommerce mağazalarını uçtan uca uzaktan yönetir: Elementor REST meta kaydı (AI sayfa üretimi) + native Elementor widget'ları (Velocity kategorisi: Ürün/Kategori Vitrini, Fayda Kutuları, Banner, Geri Sayım, Sekmeli Ürünler, Hero Slider, Markalar, Beden Rehberi, Başlık, Metin, Buton, Akordeon, Aç-Kapa, İçerik Sekmeleri), özel sipariş statüleri + kargo takip, (yakında) Türk checkout. Tüm yapılandırma velocity/v1 REST API'sinden.
 * Version:           0.51.10
 * Author:            Velocity
 * Text Domain:       velocity-storefront
 * Domain Path:       /languages
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * WC requires at least: 7.0
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Doğrudan erişim yok.
}

define( 'VST_VERSION', '0.51.10' );
define( 'VST_FILE', __FILE__ );
define( 'VST_DIR', plugin_dir_path( __FILE__ ) );
define( 'VST_URL', plugin_dir_url( __FILE__ ) );
define( 'VST_REST_NS', 'velocity/v1' );

require_once VST_DIR . 'includes/class-vst-plugin.php';

/**
 * WooCommerce HPOS (High-Performance Order Storage) uyumluluk beyanı.
 * Modern WooCommerce sipariş verisini custom tablolarda tutabilir; CRUD API kullandığımız
 * için uyumluyuz — beyan etmezsek WooCommerce uyarı gösterir.
 */
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', VST_FILE, true );
		}
	}
);

// Eklentiyi başlat.
add_action(
	'plugins_loaded',
	static function () {
		VST_Plugin::instance()->boot();
	}
);
