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
