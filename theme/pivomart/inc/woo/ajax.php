<?php
/**
 * Hafif AJAX uçları (wc-ajax): mini sepet JSON. WooCommerce'in ağır cart-fragments betiği kullanılmaz.
 *
 * @package Pivomart
 */

use Pivomart\Facts;

defined( 'ABSPATH' ) || exit;

/**
 * Sepet özeti. Plan B'de çekmece için ürün satırları da kullanılır.
 * Not: Kişisel veri içerir → yanıt asla önbelleklenmez (nocache_headers).
 */
function pm_mini_cart_data(): array {
	$cart = WC()->cart;
	if ( ! $cart ) {
		return array( 'count' => 0, 'hash' => '', 'items' => array() );
	}
	$items = array();
	foreach ( $cart->get_cart() as $key => $ci ) {
		$p = $ci['data'] ?? null;
		if ( ! $p instanceof WC_Product ) {
			continue;
		}
		$img     = wp_get_attachment_image_src( (int) $p->get_image_id(), 'woocommerce_gallery_thumbnail' );
		$items[] = array(
			'key'   => (string) $key,
			'id'    => (int) $p->get_id(),
			'name'  => wp_strip_all_tags( $p->get_name() ),
			'meta'  => wp_strip_all_tags( wc_get_formatted_cart_item_data( $ci, true ) ),
			'qty'   => (int) $ci['quantity'],
			'price' => wp_strip_all_tags( html_entity_decode( WC()->cart->get_product_price( $p ) ) ),
			'total' => wp_strip_all_tags( html_entity_decode( WC()->cart->get_product_subtotal( $p, (int) $ci['quantity'] ) ) ),
			'url'   => $p->is_visible() ? $p->get_permalink( $ci ) : '',
			'img'   => $img ? $img[0] : '',
			'max'   => $p->get_max_purchase_quantity(),
			'min'   => (int) apply_filters( 'woocommerce_quantity_input_min', 1, $p ),
		);
	}
	$progress = Facts::cart_progress();
	if ( $progress ) {
		$progress['remaining_text'] = Facts::money( (float) $progress['remaining'] );
	}
	return (array) apply_filters( 'pm_mini_cart_data', array(
		'count'    => (int) $cart->get_cart_contents_count(),
		'hash'     => (string) $cart->get_cart_hash(),
		'subtotal' => wp_strip_all_tags( html_entity_decode( $cart->get_cart_subtotal() ) ),
		'items'    => $items,
		'progress' => $progress,
		'cart_url' => wc_get_cart_url(),
		'checkout' => wc_get_checkout_url(),
	) );
}

add_action(
	'wc_ajax_pm_mini_cart',
	static function () {
		nocache_headers();
		wp_send_json( pm_mini_cart_data() );
	}
);
