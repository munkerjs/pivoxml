<?php
/**
 * Ürün kartı verisi + döngü yönlendirmesi.
 *
 * @package Pivomart
 */

use Pivomart\Badges;
use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/**
 * Kartın ihtiyaç duyduğu veriler (tek yerde; kart şablonu yalnız bunu basar).
 */
function pm_card_data( WC_Product $p ): array {
	$cfg     = (array) Settings::get( 'card', array() );
	$img_id  = (int) $p->get_image_id();
	$gallery = $p->get_gallery_image_ids();
	$created = $p->get_date_created();
	$regular = (float) ( $p->is_type( 'variable' ) ? $p->get_variation_regular_price( 'max', true ) : wc_get_price_to_display( $p, array( 'price' => (float) $p->get_regular_price() ) ) );
	$price   = (float) wc_get_price_to_display( $p );
	$badges  = Badges::for(
		array(
			'on_sale'            => $p->is_on_sale(),
			'regular'            => $regular,
			'price'              => $price,
			'created_ts'         => $created ? $created->getTimestamp() : 0,
			'now_ts'             => time(),
			'stock_status'       => $p->get_stock_status(),
			'stock_qty'          => $p->managing_stock() ? $p->get_stock_quantity() : null,
			'free_shipping_flag' => 'yes' === $p->get_meta( '_vst_free_shipping' ),
			'price_dropped_30d'  => (bool) apply_filters( 'pm_card_price_dropped', false, $p ),
			'best_seller'        => (bool) apply_filters( 'pm_card_best_seller', false, $p ),
		),
		array(
			'new_days'  => (int) ( $cfg['new_days'] ?? 30 ),
			'low_stock' => (int) ( $cfg['low_stock'] ?? 5 ),
			'free_min'  => Facts::get( 'ucretsiz_kargo_esigi' ),
		)
	);
	return array(
		'id'        => $p->get_id(),
		'url'       => $p->get_permalink(),
		'title'     => $p->get_name(),
		'image'     => $img_id,
		'image2'    => ! empty( $cfg['second_image'] ) && $gallery ? (int) $gallery[0] : 0,
		'brand'     => ! empty( $cfg['show_brand'] ) ? pm_display_brand( $p ) : null,
		'badges'    => (array) apply_filters( 'pm_card_badges', $badges, $p ),
		'in_stock'  => $p->is_in_stock(),
	);
}

/**
 * Görünen marka (Google Merchant uyumu, spec 7A): PivoXML üretici markası (_vst_brand) → Woo marka terimi.
 * Muadil üründe OEM markası (HP, Canon…) marka olarak gösterilmez.
 *
 * @return array{name:string,url:string,logo:int}|null
 */
function pm_display_brand( WC_Product $p ): ?array {
	$pid  = $p->get_parent_id() ?: $p->get_id();
	$name = trim( (string) get_post_meta( $pid, '_vst_brand', true ) );
	$url  = '';
	$logo = 0;
	$terms = get_the_terms( $pid, 'product_brand' );
	if ( $terms && ! is_wp_error( $terms ) ) {
		$t = $terms[0];
		if ( '' === $name || 0 === strcasecmp( $name, $t->name ) ) {
			$name = $t->name;
			$url  = (string) get_term_link( $t );
			$logo = (int) get_term_meta( $t->term_id, 'thumbnail_id', true );
		}
	}
	if ( '' === $name ) {
		return null;
	}
	if ( class_exists( 'VST_Merchant_Policy' ) ) {
		$name = VST_Merchant_Policy::clean_brand( $name );
		if ( '' === $name || ( VST_Merchant_Policy::is_oem( $name ) && VST_Merchant_Policy::is_compatible( $p->get_name() ) ) ) {
			return null;
		}
	}
	return array( 'name' => $name, 'url' => is_wp_error( $url ) ? '' : $url, 'logo' => $logo );
}
