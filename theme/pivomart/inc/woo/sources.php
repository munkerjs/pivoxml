<?php
/**
 * product_source alanı → ürün kimlikleri (vitrinler, kampanya listeleri). Yalnız yayımlanmış ve görünür ürünler.
 *
 * @package Pivomart
 */

use Pivomart\Cache;

defined( 'ABSPATH' ) || exit;

/** @return int[] */
function pm_source_ids( array $s, ?WC_Product $ctx = null ): array {
	$type  = $s['type'] ?? 'latest';
	$limit = max( 1, min( 24, (int) ( $s['limit'] ?? 8 ) ) );
	if ( in_array( $type, array( 'upsells', 'cross_sells', 'related' ), true ) ) {
		if ( ! $ctx ) {
			return array();
		}
		$ids = 'upsells' === $type ? $ctx->get_upsell_ids() : ( 'cross_sells' === $type ? $ctx->get_cross_sell_ids() : wc_get_related_products( $ctx->get_id(), $limit ) );
		return array_slice( array_map( 'intval', $ids ), 0, $limit );
	}
	$key = 'src-' . md5( wp_json_encode( $s ) ) . '-' . Cache::vary_key( array( 'products', 'terms' ) );
	return Cache::remember(
		$key,
		HOUR_IN_SECONDS,
		static function () use ( $s, $type, $limit ) {
			$args = array(
				'status'     => 'publish',
				'visibility' => 'catalog',
				'limit'      => $limit,
				'return'     => 'ids',
				'orderby'    => 'date',
				'order'      => 'DESC',
			);
			switch ( $type ) {
				case 'best_selling':
					$args['orderby']  = 'meta_value_num';
					$args['meta_key'] = 'total_sales'; // phpcs:ignore WordPress.DB.SlowDBQuery
					break;
				case 'most_viewed':
					// PivoXML'in günlük ürün istatistiği (son 30 gün, tekil ziyaretçi). Veri yoksa boş (vitrin/sekme gizlenir).
					$ids = pm_most_viewed_ids( $limit * 4 );
					if ( ! $ids ) {
						return array();
					}
					$args['include'] = $ids;
					$args['orderby'] = 'include';
					break;
				case 'on_sale':
					$ids             = wc_get_product_ids_on_sale();
					$args['include'] = $ids ? $ids : array( 0 );
					break;
				case 'featured':
					$args['featured'] = true;
					break;
				case 'category':
				case 'brand':
				case 'tag':
					$tax  = array( 'category' => 'product_cat', 'brand' => 'product_brand', 'tag' => 'product_tag' )[ $type ];
					$term = get_term( (int) ( $s['term'] ?? 0 ), $tax );
					if ( ! $term || is_wp_error( $term ) ) {
						return array();
					}
					$args['tax_query'] = array( array( 'taxonomy' => $tax, 'terms' => array( $term->term_id ) ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
					break;
				case 'ids':
					if ( empty( $s['ids'] ) ) {
						return array();
					}
					$args['include'] = array_map( 'intval', $s['ids'] );
					$args['orderby'] = 'include';
					break;
			}
			switch ( $s['orderby'] ?? 'default' ) {
				case 'price':
					$args['orderby'] = 'price';
					$args['order']   = 'ASC';
					break;
				case 'price-desc':
					$args['orderby'] = 'price';
					$args['order']   = 'DESC';
					break;
				case 'popularity':
					$args['orderby']  = 'meta_value_num';
					$args['meta_key'] = 'total_sales'; // phpcs:ignore WordPress.DB.SlowDBQuery
					break;
				case 'rand':
					$args['orderby'] = 'rand';
					break;
				case 'date':
					$args['orderby'] = 'date';
					break;
			}
			// Stokta olanlar önce (tükenen ürün vitrini doldurmasın).
			$args['stock_status'] = 'instock';
			$ids                  = wc_get_products( $args );
			if ( count( $ids ) < $limit && 'ids' !== $type ) {
				unset( $args['stock_status'] );
				$args['exclude'] = $ids;
				$args['limit']   = $limit - count( $ids );
				$ids             = array_merge( $ids, wc_get_products( $args ) );
			}
			return array_map( 'intval', $ids );
		}
	);
}

/** Son 30 günde en çok tekil ziyaretçi alan ürünler (PivoXML performans tablosu; yoksa boş). @return int[] */
function pm_most_viewed_ids( int $n ): array {
	global $wpdb;
	$t = $wpdb->prefix . 'vst_performance_daily';
	if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) !== $t ) { // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return array();
	}
	$ids = $wpdb->get_col( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prepare(
			"SELECT dimension FROM {$t} WHERE kind = 'product' AND is_admin = 0 AND day >= %s GROUP BY dimension ORDER BY SUM(visitors) DESC LIMIT %d", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- tablo adı önekten.
			gmdate( 'Y-m-d', time() - 30 * DAY_IN_SECONDS ),
			$n
		)
	);
	return array_values( array_filter( array_map( 'intval', (array) $ids ) ) );
}

/** Kaynağın "tümünü gör" bağlantısı. */
function pm_source_url( array $s ): string {
	$type = $s['type'] ?? '';
	if ( in_array( $type, array( 'category', 'brand', 'tag' ), true ) ) {
		$tax  = array( 'category' => 'product_cat', 'brand' => 'product_brand', 'tag' => 'product_tag' )[ $type ];
		$link = get_term_link( (int) ( $s['term'] ?? 0 ), $tax );
		return is_wp_error( $link ) ? '' : $link;
	}
	$shop = wc_get_page_permalink( 'shop' );
	return array(
		'best_selling' => add_query_arg( 'orderby', 'popularity', $shop ),
		'latest'       => add_query_arg( 'orderby', 'date', $shop ),
		'on_sale'      => add_query_arg( 'pm_quick', 'sale', $shop ),
	)[ $type ] ?? '';
}
