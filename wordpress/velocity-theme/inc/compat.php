<?php
/**
 * Velocity Storefront EKLENTİSİ ile uyum.
 *
 * Eklentinin v0.20.0+ sürümü bu tema aktifken kendi header/footer/sağdan-sepetini zaten render
 * etmez (`function_exists('vt_header')` kontrolü). Ancak müşteri sitesinde ESKİ bir eklenti sürümü
 * kurulu olabilir — o sürümler koşulsuz render eder ve sayfada İKİ header + İKİ footer belirir.
 *
 * Bu yüzden tema, eklentinin sunum kancalarını burada da söker: hangi taraf güncel olursa olsun
 * çift chrome oluşmaz. Eklentinin işlevsel parçalarına (REST, checkout, sipariş statüleri, adet
 * paketi) DOKUNULMAZ — yalnız görsel katman.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'after_setup_theme', 'vt_unhook_plugin_chrome', 20 );
/**
 * Eklentinin header/footer/side-cart kancalarını kaldır.
 *
 * `after_setup_theme` seçildi: eklenti kancalarını `plugins_loaded` üzerinde bağlar, bu kanca ondan
 * SONRA çalışır — yani sökme her zaman bağlamanın ardına düşer.
 */
function vt_unhook_plugin_chrome() {
	if ( ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
		return;
	}
	$p = VST_Plugin::instance();
	if ( ! $p ) {
		return;
	}

	if ( ! empty( $p->header ) && is_object( $p->header ) ) {
		remove_filter( 'body_class', array( $p->header, 'body_class' ) );
		remove_action( 'wp_enqueue_scripts', array( $p->header, 'enqueue' ) );
		remove_action( 'wp_body_open', array( $p->header, 'render' ), 5 );
	}
	if ( ! empty( $p->footer ) && is_object( $p->footer ) ) {
		remove_filter( 'body_class', array( $p->footer, 'body_class' ) );
		remove_action( 'wp_footer', array( $p->footer, 'render' ), 5 );
	}
	if ( ! empty( $p->sidecart ) && is_object( $p->sidecart ) ) {
		remove_action( 'wp_footer', array( $p->sidecart, 'render_drawer' ) );
		remove_filter( 'woocommerce_add_to_cart_fragments', array( $p->sidecart, 'fragments' ) );
		// AJAX sepete-ekle zorlamasını tema kendi kuralıyla yapar (yönetimde zorlamaz).
		remove_filter( 'pre_option_woocommerce_enable_ajax_add_to_cart', array( $p->sidecart, 'force_ajax_add' ) );
	}
}
