<?php
/**
 * WooCommerce Store API köprüsü: çekmece, sayaç ve ücretsiz kargo çubuğu WooCommerce'in resmi sepet API'sinden
 * (/wp-json/wc/store/v1/cart) beslenir. Tema verisi sepet yanıtına `extensions.pivomart` olarak eklenir:
 * biçimlenmiş satırlar, ücretsiz kargo ilerlemesi (WooCommerce kargo ayarından canlı), tamamlayıcı ürün önerileri.
 *
 * @package Pivomart
 */

use Automattic\WooCommerce\StoreApi\Schemas\V1\CartSchema;

defined( 'ABSPATH' ) || exit;

// woocommerce_blocks_loaded tema yüklenmeden (plugins_loaded) tetiklenir; tema için init yeterince erkendir.
add_action(
	'init',
	static function () {
		if ( ! function_exists( 'woocommerce_store_api_register_endpoint_data' ) ) {
			return;
		}
		woocommerce_store_api_register_endpoint_data(
			array(
				'endpoint'        => CartSchema::IDENTIFIER,
				'namespace'       => 'pivomart',
				'data_callback'   => static function () {
					// Kişisel veri: LiteSpeed vb. sayfa önbellekleri bu yanıtı asla saklamasın (Store API ayrıca no-store gönderir).
					do_action( 'litespeed_control_set_nocache', 'pivomart cart' );
					return pm_mini_cart_data();
				},
				'schema_callback' => static fn() => array(
					'count'    => array( 'type' => 'integer', 'readonly' => true ),
					'hash'     => array( 'type' => 'string', 'readonly' => true ),
					'subtotal' => array( 'type' => 'string', 'readonly' => true ),
					'items'    => array( 'type' => 'array', 'readonly' => true ),
					'progress' => array( 'type' => array( 'object', 'null' ), 'readonly' => true ),
					'suggest'  => array( 'type' => 'array', 'readonly' => true ),
					'cart_url' => array( 'type' => 'string', 'readonly' => true ),
					'checkout' => array( 'type' => 'string', 'readonly' => true ),
				),
				'schema_type'     => ARRAY_A,
			)
		);
	}
);

/*
 * Store API adet sınırlarını klasik adet kutusu filtreleriyle eşitle: PivoXML paket/en az adet gibi kurallar
 * (woocommerce_quantity_input_args) çekmecede ve sepet API'sinde de geçerli olsun.
 */
add_filter(
	'woocommerce_store_api_product_quantity_minimum',
	static function ( $min, $product ) {
		if ( ! $product instanceof WC_Product ) {
			return $min;
		}
		$args = apply_filters( 'woocommerce_quantity_input_args', array( 'min_value' => $min ), $product );
		return max( (int) $min, (int) ( $args['min_value'] ?? $min ) );
	},
	10,
	2
);
