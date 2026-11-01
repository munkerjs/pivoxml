<?php
/**
 * Mini sepet verisi. İstemciye WooCommerce Store API sepet yanıtının `extensions.pivomart` alanıyla gider
 * (inc/woo/store-api.php); WooCommerce'in ağır cart-fragments betiği kullanılmaz.
 *
 * @package Pivomart
 */

use Pivomart\Facts;

defined( 'ABSPATH' ) || exit;

/**
 * Sepet özeti: çekmece satırları, ara toplam, ücretsiz kargo ilerlemesi (+ pm_mini_cart_data filtresiyle öneriler).
 * Not: Kişisel veri içerir → yanıt asla önbelleklenmez.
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
		$img     = wp_get_attachment_image_src( (int) $p->get_image_id(), PM_IMG );
		// Adet kuralı (PivoXML paket: en az = artış = 12 vb.) — çekmece +/− her veri kaynağında bunu kullanır.
		$qargs   = apply_filters( 'woocommerce_quantity_input_args', array( 'min_value' => 1, 'step' => 1 ), $p );
		$items[] = array(
			'key'   => (string) $key,
			'id'    => (int) $p->get_id(),
			'name'  => html_entity_decode( wp_strip_all_tags( $p->get_name() ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ), // İstemcide textContent ile yazılır (&amp; → &).
			'meta'  => wp_strip_all_tags( wc_get_formatted_cart_item_data( $ci, true ) ),
			'qty'   => (int) $ci['quantity'],
			'price' => wp_strip_all_tags( html_entity_decode( WC()->cart->get_product_price( $p ) ) ),
			'total' => wp_strip_all_tags( html_entity_decode( WC()->cart->get_product_subtotal( $p, (int) $ci['quantity'] ) ) ),
			'url'   => $p->is_visible() ? $p->get_permalink( $ci ) : '',
			'img'   => $img ? $img[0] : '',
			'max'   => $p->get_max_purchase_quantity(),
			'min'   => max( 1, (int) ( $qargs['min_value'] ?? 1 ) ),
			'step'  => max( 1, (int) ( $qargs['step'] ?? 1 ) ),
		);
	}
	$progress = Facts::cart_progress();
	if ( $progress ) {
		$progress['remaining_text'] = Facts::money( (float) $progress['remaining'] );
	}
	return (array) apply_filters( 'pm_mini_cart_data', array(
		'count'    => (int) $cart->get_cart_contents_count(),
		'hash'     => (string) $cart->get_cart_hash(),
		'subtotal' => wp_strip_all_tags( html_entity_decode( wc_price( (float) $cart->get_displayed_subtotal() ) ) ), // etiket zaten "KDV dahil" diyor; tekrar ek yok.
		'items'    => $items,
		'progress' => $progress,
		'cart_url' => wc_get_cart_url(),
		'checkout' => wc_get_checkout_url(),
	) );
}
