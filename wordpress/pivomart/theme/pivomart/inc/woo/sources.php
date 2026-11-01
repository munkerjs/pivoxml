<?php
/**
 * product_source alanı → ürün kimlikleri (vitrinler, kampanya listeleri). Yalnız yayımlanmış ve görünür ürünler.
 *
 * @package Pivomart
 */

use Pivomart\Cache;

defined( 'ABSPATH' ) || exit;

/** Fotoğrafı olmayan ürünler sona (Pivomart → Ürün kartı ve liste); kendi aralarındaki sıra korunur. */
function pm_noimg_last(): bool {
	return (bool) \Pivomart\Settings::get( 'archive.noimg_last', true );
}

/** @param int[] $ids @return int[] Fotoğraflılar önce (ayar kapalıysa aynen). */
function pm_images_first( array $ids ): array {
	if ( count( $ids ) < 2 || ! pm_noimg_last() ) {
		return $ids;
	}
	update_meta_cache( 'post', $ids ); // Tek sorgu.
	$with = array();
	$without = array();
	foreach ( $ids as $id ) {
		if ( (int) get_post_meta( (int) $id, '_thumbnail_id', true ) > 0 ) {
			$with[] = $id;
		} else {
			$without[] = $id;
		}
	}
	return array_merge( $with, $without );
}

/** "Son fırsatlar": stoğu eşiğin altında (1…N-1), stokta, yayımda ürünler; en az kalan önce. Varyasyon → ana ürün. @return int[] */
function pm_lowstock_ids(): array {
	$max = max( 2, (int) \Pivomart\Settings::get( 'archive.lowstock_max', 10 ) );
	return Cache::remember(
		'lowstock-' . $max . '-' . Cache::vary_key( array( 'products' ) ),
		HOUR_IN_SECONDS,
		static function () use ( $max ) {
			global $wpdb;
			$rows = $wpdb->get_col( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare(
					"SELECT IF( p.post_type = 'product_variation', p.post_parent, p.ID ) AS pid
					FROM {$wpdb->wc_product_meta_lookup} l JOIN {$wpdb->posts} p ON p.ID = l.product_id
					WHERE l.stock_status = 'instock' AND l.stock_quantity IS NOT NULL AND l.stock_quantity > 0 AND l.stock_quantity < %d
					AND p.post_status = 'publish' AND p.post_type IN ( 'product', 'product_variation' )
					ORDER BY l.stock_quantity ASC, l.total_sales DESC LIMIT 2000",
					$max
				)
			);
			return array_values( array_unique( array_map( 'intval', (array) $rows ) ) );
		}
	);
}

/** @return int[] */
function pm_source_ids( array $s, ?WC_Product $ctx = null ): array {
	$type  = $s['type'] ?? 'latest';
	$limit = max( 1, min( 24, (int) ( $s['limit'] ?? 8 ) ) );
	if ( in_array( $type, array( 'upsells', 'cross_sells', 'related' ), true ) ) {
		if ( ! $ctx ) {
			return array();
		}
		$ids = 'upsells' === $type ? $ctx->get_upsell_ids() : ( 'cross_sells' === $type ? $ctx->get_cross_sell_ids() : wc_get_related_products( $ctx->get_id(), $limit ) );
		$ids = array_map( 'intval', $ids );
		return array_slice( 'related' === $type ? pm_images_first( $ids ) : $ids, 0, $limit ); // Yukarı/çapraz satış elle seçilir: sırası korunur.
	}
	$key = 'src-' . md5( wp_json_encode( $s ) ) . '-' . (int) pm_noimg_last() . '-' . Cache::vary_key( array( 'products', 'terms' ) );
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
				case 'low_stock':
					$ids = array_slice( pm_lowstock_ids(), 0, $limit * 4 );
					if ( ! $ids ) {
						return array();
					}
					$args['include'] = $ids;
					$args['orderby'] = 'include'; // En az stoğu kalan önce.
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
			$ids = array_map( 'intval', $ids );
			return 'ids' === $type ? $ids : pm_images_first( $ids ); // Elle seçilenlerin sırası korunur.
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
