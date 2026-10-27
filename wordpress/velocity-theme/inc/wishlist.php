<?php
/**
 * Favoriler — hesap senkronu. Liste ziyaretçide tarayıcıda (localStorage `vt_wishlist`) tutulur; GİRİŞLİ kullanıcıda
 * ayrıca kullanıcı meta'sına (`vt_wishlist`, ürün id'leri) yazılır → telefonda eklenen favori bilgisayarda da görünür.
 *
 * GET  /wp-json/velocity-theme/v1/wishlist        → { items: [{id,name,url,img,price}] } (yalnız yayındaki ürünler)
 * POST /wp-json/velocity-theme/v1/wishlist {ids}  → listeyi kaydeder, aynı biçimde döner.
 * Çerez kimliği + `wp_rest` nonce ile (VT.wishSync); theme.js açılışta yerel listeyle BİRLEŞTİRİR (birleşim, kayıp yok).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const VT_WISHLIST_META = 'vt_wishlist';
const VT_WISHLIST_MAX  = 100;

add_action(
	'rest_api_init',
	static function () {
		$auth = static function () {
			return is_user_logged_in();
		};
		register_rest_route(
			'velocity-theme/v1',
			'/wishlist',
			array(
				array(
					'methods'             => 'GET',
					'permission_callback' => $auth,
					'callback'            => 'vt_wishlist_get',
				),
				array(
					'methods'             => 'POST',
					'permission_callback' => $auth,
					'callback'            => 'vt_wishlist_save',
					'args'                => array( 'ids' => array( 'type' => 'array', 'required' => true, 'items' => array( 'type' => 'integer' ) ) ),
				),
			)
		);
	}
);

/** Kayıtlı + hâlâ yayında/görünür ürünler → favoriler çekmecesinin beklediği zengin kayıtlar. */
function vt_wishlist_items( array $ids ) {
	$items = array();
	if ( ! function_exists( 'wc_get_product' ) ) {
		return $items;
	}
	foreach ( $ids as $id ) {
		$p = wc_get_product( (int) $id );
		if ( ! $p || 'publish' !== get_post_status( $p->get_id() ) || ! $p->is_visible() ) {
			continue;
		}
		$img     = $p->get_image_id() ? wp_get_attachment_image_url( $p->get_image_id(), 'woocommerce_thumbnail' ) : '';
		$items[] = array(
			'id'    => (string) $p->get_id(),
			'name'  => $p->get_name(),
			'url'   => get_permalink( $p->get_id() ),
			'img'   => $img ? (string) $img : '',
			'price' => html_entity_decode( wp_strip_all_tags( $p->get_price_html() ), ENT_QUOTES, 'UTF-8' ),
		);
	}
	return $items;
}

function vt_wishlist_ids( $user_id ) {
	$ids = get_user_meta( $user_id, VT_WISHLIST_META, true );
	return is_array( $ids ) ? array_values( array_filter( array_map( 'absint', $ids ) ) ) : array();
}

function vt_wishlist_get() {
	$res = rest_ensure_response( array( 'items' => vt_wishlist_items( vt_wishlist_ids( get_current_user_id() ) ) ) );
	$res->header( 'Cache-Control', 'private, no-store' );
	return $res;
}

function vt_wishlist_save( WP_REST_Request $r ) {
	$ids = array_slice( array_values( array_unique( array_filter( array_map( 'absint', (array) $r->get_param( 'ids' ) ) ) ) ), 0, VT_WISHLIST_MAX );
	// Yalnız gerçek ürünler saklanır (başka gönderi tiplerinin id'leri meta'ya girmesin).
	$ids = array_values( array_filter( $ids, static function ( $id ) {
		$type = get_post_type( $id );
		return 'product' === $type || 'product_variation' === $type;
	} ) );
	update_user_meta( get_current_user_id(), VT_WISHLIST_META, $ids );
	$res = rest_ensure_response( array( 'items' => vt_wishlist_items( $ids ) ) );
	$res->header( 'Cache-Control', 'private, no-store' );
	return $res;
}
