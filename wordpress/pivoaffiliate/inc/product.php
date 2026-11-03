<?php
/**
 * Ürün (inceleme) verisi ve ortaklık bağlantıları.
 *
 * Bağlantı kuralları (sözleşme): harici bağlantı yeni sekmede, `rel="sponsored nofollow noopener"`; ürünün `_pa_click`
 * metası (PivoXML'in imzalı sayaç adresi, yalnız https) varsa `data-pa-click` ile eklenir → pa.js navigator.sendBeacon.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Harici (affiliate) ürün mü? */
function pa_is_affiliate( $product ): bool {
	return $product instanceof WC_Product && $product->is_type( 'external' );
}

/** Ürünün temiz verisi (istek boyunca önbellekli). Ürün yoksa boş iskelet. */
function pa_product_data( int $id ): array {
	static $cache = array();
	if ( isset( $cache[ $id ] ) ) {
		return $cache[ $id ];
	}
	$product = function_exists( 'wc_get_product' ) ? wc_get_product( $id ) : null;
	$meta    = array();
	foreach ( array( '_pa_verdict', '_pa_best_for', '_pa_highlights', '_pa_pros', '_pa_cons', '_pa_specs', '_pa_videos', '_pa_faq', '_pa_updated', '_vst_brand', '_pa_asin', '_pa_marketplace', '_pa_platform', '_pa_click', '_pa_unavailable' ) as $k ) {
		$meta[ $k ] = get_post_meta( $id, $k, true );
	}
	$d              = pa_clean_product_meta( $meta );
	$url            = pa_is_affiliate( $product ) ? (string) $product->get_product_url() : '';
	$d['id']        = $id;
	$d['name']      = $product ? (string) $product->get_name() : '';
	$d['url']       = preg_match( '#^https?://#i', $url ) ? $url : '';
	$d['permalink'] = $product ? (string) $product->get_permalink() : '';
	$d['image_id']  = $product ? (int) $product->get_image_id() : 0;
	$d['gallery']   = $product ? array_map( 'intval', $product->get_gallery_image_ids() ) : array();
	$d['excerpt']   = $product ? pa_str( $product->get_short_description(), 400 ) : '';
	$d['platform']  = pa_platform( $d['platform'], $d['marketplace'], $d['url'] );
	if ( '' === $d['verdict'] ) {
		$d['verdict'] = $d['excerpt'];
	}
	return $cache[ $id ] = $d;
}

/** Ortaklık bağlantısı öznitelikleri (kaçışlı). */
function pa_link_attrs( array $d ): string {
	$a = ' target="_blank" rel="sponsored nofollow noopener"';
	if ( '' !== $d['click'] ) {
		$a .= ' data-pa-click="' . esc_url( $d['click'] ) . '"';
	}
	return $a;
}

/**
 * Satın al / platformda gör bağlantısı. Metin anahtarı platformlu (pa_buy, pa_card_buy, pa_sticky_buy).
 * Bağlantı yoksa ''.
 */
function pa_buy_link( array $d, string $text_key = 'pa_buy', string $class = 'pa-btn pa-btn--buy' ): string {
	if ( '' === $d['url'] ) {
		return '';
	}
	return '<a class="' . esc_attr( $class ) . '" href="' . esc_url( $d['url'] ) . '" data-pa-buy="' . esc_attr( $text_key ) . '"' . pa_link_attrs( $d ) . '>'
		. '<span>' . esc_html( pa_tp( $text_key, $d['platform'] ) ) . '</span>' . pa_icon( 'external-link' ) . '</a>';
}

/** Ortaklık açıklaması: Amazon ürününde Amazon'un zorunlu cümlesi, diğerlerinde genel cümle. */
function pa_disclosure_for( array $d ): string {
	return 'amazon' === ( $d['platform']['key'] ?? '' ) ? pa_t( 'pa_disclosure_amazon' ) : pa_t( 'pa_disclosure' );
}

/** Ürünün en özel (en derin) kategorisi. */
function pa_product_leaf_cat( int $id ): ?WP_Term {
	$terms = get_the_terms( $id, 'product_cat' );
	if ( ! is_array( $terms ) || ! $terms ) {
		return null;
	}
	$best  = null;
	$depth = -1;
	foreach ( $terms as $t ) {
		$n = count( get_ancestors( $t->term_id, 'product_cat', 'taxonomy' ) );
		if ( $n > $depth ) {
			$best  = $t;
			$depth = $n;
		}
	}
	return $best;
}

/** Benzer ürünler: aynı en özel kategorideki diğer yayındaki ürünler (en yeni önce). */
function pa_related_ids( int $id, int $limit ): array {
	if ( $limit < 1 ) {
		return array();
	}
	$cat = pa_product_leaf_cat( $id );
	if ( ! $cat ) {
		return array();
	}
	$q = new WP_Query(
		array(
			'post_type'              => 'product',
			'post_status'            => 'publish',
			'posts_per_page'         => $limit,
			'post__not_in'           => array( $id ),
			'fields'                 => 'ids',
			'no_found_rows'          => true,
			'ignore_sticky_posts'    => true,
			'update_post_term_cache' => false,
			'tax_query'              => array( array( 'taxonomy' => 'product_cat', 'field' => 'term_id', 'terms' => array( $cat->term_id ) ) ), // phpcs:ignore WordPress.DB.SlowDBQuery
		)
	);
	return array_map( 'intval', $q->posts );
}

/** parts/<ad>.php'yi $d (ürün verisi) ile çalıştırır. */
function pa_part( string $name, array $d = array(), array $args = array() ): void {
	$file = PA_DIR . '/parts/' . preg_replace( '/[^a-z0-9\-]/', '', $name ) . '.php';
	if ( is_file( $file ) ) {
		include $file;
	}
}
