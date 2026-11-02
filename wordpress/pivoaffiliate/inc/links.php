<?php
/**
 * Affiliate bağlantıları: harici ürün butonları yeni sekmede, rel="sponsored nofollow noopener" ile açılır
 * (Google: ücretli bağlantı işareti; Amazon: kimlikli link). Buton metni ayardan/dil paketinden.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Ürünün Amazon (kimlikli) linki — WooCommerce harici ürün URL'si. */
function pa_buy_url( $product ): string {
	return pa_is_affiliate( $product ) ? (string) $product->get_product_url() : '';
}

/** Affiliate bağlantı öznitelikleri (kaçışlı). Ürün verilirse tıklama sayacı adresi (PivoXML, imzalı) eklenir. */
function pa_link_attrs( $product = null ): string {
	$click = $product instanceof WC_Product ? (string) get_post_meta( $product->get_id(), '_pa_click', true ) : '';
	$attr  = preg_match( '#^https://#i', $click ) ? ' data-pa-click="' . esc_url( $click ) . '"' : '';
	return ' target="_blank" rel="sponsored nofollow noopener"' . $attr;
}

// Kart / liste butonu.
add_filter(
	'woocommerce_loop_add_to_cart_link',
	static function ( $html, $product ) {
		if ( ! pa_is_affiliate( $product ) || '' === pa_buy_url( $product ) ) {
			return $html;
		}
		$text = function_exists( 'pm_txt' ) ? pm_txt( 'pa_card_buy' ) : '';
		return '<a href="' . esc_url( pa_buy_url( $product ) ) . '" class="button pm-btn pm-btn--sm pa-card-buy" data-pa-buy="card"' . pa_link_attrs( $product ) . '>'
			. esc_html( '' !== $text ? $text : $product->single_add_to_cart_text() ) . '</a>';
	},
	20,
	2
);

// WooCommerce'in harici ürün buton metni (şablon dışı yerlerde).
add_filter(
	'woocommerce_product_single_add_to_cart_text',
	static function ( $text, $product ) {
		if ( pa_is_affiliate( $product ) && function_exists( 'pm_txt' ) && '' !== pm_txt( 'pa_buy' ) ) {
			return pm_txt( 'pa_buy' );
		}
		return $text;
	},
	20,
	2
);
