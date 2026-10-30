<?php
/**
 * PivoXML (velocity-storefront) uyumu.
 * Eklenti Woodmart/velocity-theme'e göre ayrışan yerlerde tema tarafında eşdeğer kancaları sağlar; eklentiye dokunmaz.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

/**
 * Merchant uyumu (spec 7A): tükenmiş üründe "X iş günü içinde kargoda" tahmini gösterilmez.
 * PivoXML tahmini teslimatı öncelik 25'te basar; ürün stokta değilse o istekte kancayı kaldırırız.
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		global $product;
		if ( ! $product instanceof WC_Product || $product->is_in_stock() || ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$plugin = VST_Plugin::instance();
		if ( isset( $plugin->delivery ) && is_object( $plugin->delivery ) ) {
			remove_action( 'woocommerce_single_product_summary', array( $plugin->delivery, 'auto_render' ), 25 );
		}
	},
	24
);

/**
 * Yetkili Satıcı kartı (PivoXML, marka bazlı): eklentinin 36. sıradaki konumu yerine fiyat/ödeme bilgisinin hemen
 * altında (15) gösterilir — satın alma kararından önce görülsün. Kart yine eklentinin kendi kuralıyla üretilir
 * (belgesi olmayan markada ve muadil üründe gösterilmez — Merchant).
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		if ( ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$seller = VST_Plugin::instance()->authorized_seller ?? null;
		if ( ! is_object( $seller ) || ! method_exists( $seller, 'auto_render' ) || 36 !== has_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ) ) ) {
			return;
		}
		remove_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ), 36 );
		// auto_render eklentinin "otomatik göster" ayarına da uyar.
		add_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ), 15 );
	},
	1
);
