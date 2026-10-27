<?php
/**
 * Canlı ürün araması — arama kutusuna yazdıkça açılan sonuç listesi (WoodMart "AJAX search" karşılığı).
 *
 * GET /wp-json/velocity-theme/v1/search?q=toner → en fazla 8 ürün (ad/SKU eşleşmesi; SKU önce) + 4 kategori.
 * Yalnız yayında + aramada görünür ürünler; WooCommerce "stokta olmayanları gizle" ayarına uyar. Sonuç anonim
 * bağlamda hesaplanır (REST çerez nonce'suz → ziyaretçi fiyatı) ve 10 dk önbelleğe alınır. İstemci: theme.js `vtLiveSearch`.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const VT_SEARCH_LIMIT = 8;

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'velocity-theme/v1',
			'/search',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true', // yalnız yayındaki ürünlerin herkese açık bilgisi
				'callback'            => 'vt_search_rest',
				'args'                => array( 'q' => array( 'type' => 'string', 'required' => true ) ),
			)
		);
	}
);

/** Aramada görünmemesi gereken ürünler: katalog görünürlüğü "aramada gizli" + (ayar açıksa) stok dışı. */
function vt_search_visibility_tax() {
	$terms = array( 'exclude-from-search' );
	if ( 'yes' === get_option( 'woocommerce_hide_out_of_stock_items' ) ) {
		$terms[] = 'outofstock';
	}
	return array(
		array(
			'taxonomy' => 'product_visibility',
			'field'    => 'name',
			'terms'    => $terms,
			'operator' => 'NOT IN',
		),
	);
}

/** SKU önek eşleşmesi (wc_product_meta_lookup) → üst ürün id'leri. Kod gibi görünmeyen sorguda boş. */
function vt_search_sku_ids( $q ) {
	global $wpdb;
	if ( strlen( $q ) < 3 || preg_match( '/\s/', $q ) ) {
		return array();
	}
	$table = $wpdb->prefix . 'wc_product_meta_lookup';
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$rows = $wpdb->get_col( $wpdb->prepare( "SELECT product_id FROM {$table} WHERE sku LIKE %s LIMIT 20", $wpdb->esc_like( $q ) . '%' ) );
	$ids  = array();
	foreach ( (array) $rows as $id ) {
		$id     = (int) $id;
		$parent = (int) wp_get_post_parent_id( $id );
		$ids[]  = $parent ? $parent : $id;
	}
	return array_values( array_unique( array_filter( $ids ) ) );
}

/** REST: canlı arama sonuçları. */
function vt_search_rest( WP_REST_Request $r ) {
	if ( ! function_exists( 'wc_get_product' ) ) {
		return new WP_Error( 'vt_no_wc', 'WooCommerce yok', array( 'status' => 404 ) );
	}
	$q = trim( wp_strip_all_tags( (string) $r->get_param( 'q' ) ) );
	$q = function_exists( 'mb_substr' ) ? mb_substr( $q, 0, 80 ) : substr( $q, 0, 80 );
	$len = function_exists( 'mb_strlen' ) ? mb_strlen( $q ) : strlen( $q );
	if ( $len < 2 ) {
		return rest_ensure_response( array( 'products' => array(), 'cats' => array() ) );
	}

	// 10 dk sunucu önbelleği (kalıcı nesne önbelleği yoksa wp_options'a autoload'suz yazılır; süresi geçenleri WP
	// günlük temizler). Herkese açık uç → aynı sorgunun tekrarı veritabanını yormasın. Yanıt ayrıca 60 sn HTTP önbellekli.
	$key    = 'vt_ls_' . md5( strtolower( $q ) . '|' . get_locale() );
	$cached = get_transient( $key );
	if ( is_array( $cached ) ) {
		$res = rest_ensure_response( $cached );
		$res->header( 'Cache-Control', 'public, max-age=60' );
		return $res;
	}

	$sku_ids = vt_search_sku_ids( $q );
	$found   = new WP_Query(
		array(
			'post_type'              => 'product',
			'post_status'            => 'publish',
			's'                      => $q,
			'posts_per_page'         => VT_SEARCH_LIMIT,
			'fields'                 => 'ids',
			'no_found_rows'          => true,
			'has_password'           => false,
			'tax_query'              => vt_search_visibility_tax(), // phpcs:ignore WordPress.DB.SlowDBQuery
			'update_post_term_cache' => false,
			// Yalnız ad + kısa açıklama (WP ≥6.2): uzun ürün açıklamalarında LIKE taraması büyük katalogda pahalı.
			'search_columns'         => array( 'post_title', 'post_excerpt' ),
		)
	);
	$ids = array_slice( array_values( array_unique( array_merge( $sku_ids, array_map( 'intval', $found->posts ) ) ) ), 0, VT_SEARCH_LIMIT * 2 );

	$hidden = array();
	if ( $sku_ids ) {
		// SKU eşleşmeleri WP_Query'den geçmedi → görünürlük kuralını onlara da uygula.
		$hidden = get_posts(
			array(
				'post_type'      => 'product',
				'post__in'       => $sku_ids,
				'fields'         => 'ids',
				'posts_per_page' => -1,
				'tax_query'      => array( // phpcs:ignore WordPress.DB.SlowDBQuery
					array(
						'taxonomy' => 'product_visibility',
						'field'    => 'name',
						'terms'    => vt_search_visibility_tax()[0]['terms'],
					),
				),
			)
		);
	}

	$products = array();
	foreach ( $ids as $id ) {
		if ( count( $products ) >= VT_SEARCH_LIMIT ) {
			break;
		}
		$p = wc_get_product( $id );
		// is_visible() REST'te is_search() false olduğundan "yalnız aramada görünür" ürünleri de gizlerdi → görünürlüğü
		// kendimiz denetleriz (gizli/stok dışı zaten vergi sorgusu + $hidden ile elendi).
		if ( ! $p || in_array( $id, $hidden, true ) || 'publish' !== get_post_status( $id ) || post_password_required( $id )
			|| ! in_array( $p->get_catalog_visibility(), array( 'visible', 'search' ), true ) ) {
			continue;
		}
		$img_id     = $p->get_image_id();
		$products[] = array(
			'id'    => $p->get_id(),
			'name'  => $p->get_name(),
			'url'   => $p->get_permalink(),
			'img'   => $img_id ? (string) wp_get_attachment_image_url( $img_id, 'woocommerce_gallery_thumbnail' ) : (string) wc_placeholder_img_src( 'woocommerce_gallery_thumbnail' ),
			'price' => wp_kses_post( $p->get_price_html() ),
			'sku'   => (string) $p->get_sku(),
			'stock' => $p->is_in_stock(),
		);
	}

	$cats  = array();
	$terms = get_terms(
		array(
			'taxonomy'   => 'product_cat',
			'name__like' => $q,
			'hide_empty' => true,
			'number'     => 4,
			'orderby'    => 'count',
			'order'      => 'DESC',
		)
	);
	if ( ! is_wp_error( $terms ) ) {
		foreach ( $terms as $t ) {
			$link = get_term_link( $t );
			if ( is_wp_error( $link ) ) {
				continue;
			}
			$cats[] = array( 'name' => $t->name, 'url' => $link, 'count' => (int) $t->count );
		}
	}

	$data = array( 'products' => $products, 'cats' => $cats );
	set_transient( $key, $data, 10 * MINUTE_IN_SECONDS );
	$res = rest_ensure_response( $data );
	$res->header( 'Cache-Control', 'public, max-age=60' );
	return $res;
}
