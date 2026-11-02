<?php
/**
 * Yapısal veri: affiliate ürününde fiyat/teklif ve puan gösterilmediği için Product JSON-LD'den offers, aggregateRating
 * ve review çıkarılır (görünmeyen veriyi işaretlemek Google kuralına aykırı). SSS bölümü FAQPage olarak single.php'de.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_filter(
	'woocommerce_structured_data_product',
	static function ( $markup, $product ) {
		if ( pa_is_affiliate( $product ) && is_array( $markup ) ) {
			unset( $markup['offers'], $markup['aggregateRating'], $markup['review'] );
			$brand = get_post_meta( $product->get_id(), '_vst_brand', true );
			if ( is_string( $brand ) && '' !== trim( $brand ) ) {
				$markup['brand'] = array( '@type' => 'Brand', 'name' => trim( $brand ) );
			}
		}
		return $markup;
	},
	20,
	2
);
