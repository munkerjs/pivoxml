<?php
/**
 * Kategori sayfası filtreleri: veri (önbellekli SQL) + sorguya uygulama.
 * Parametreler: pm_brand (virgüllü slug), pm_stock=1, pm_quick=sale|new, min_price/max_price (Woo),
 * filter_<öznitelik> (Woo katmanlı gezinme), orderby (Woo), per_page.
 * Filtre bağlantıları rel=nofollow — tarama patlaması olmasın.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Facts;

defined( 'ABSPATH' ) || exit;

const PM_PER_PAGE = array( 24, 48, 96 );

function pm_get_param( string $key ): string {
	return isset( $_GET[ $key ] ) ? sanitize_text_field( wp_unslash( $_GET[ $key ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
}

/** @return string[] */
function pm_param_list( string $key ): array {
	$v = pm_get_param( $key );
	return '' === $v ? array() : array_values( array_filter( array_map( 'sanitize_title', explode( ',', $v ) ) ) );
}

/** Geçerli arşivin kategori bağlamı (mağaza ise 0). */
function pm_archive_cat(): int {
	$o = get_queried_object();
	return ( $o instanceof WP_Term && 'product_cat' === $o->taxonomy ) ? (int) $o->term_id : 0;
}

/** Kategori + alt kategorilerindeki yayımlanmış ürünlerin SQL alt sorgusu. */
function pm_cat_products_sql( int $cat ): string {
	global $wpdb;
	$base = "SELECT p.ID FROM {$wpdb->posts} p WHERE p.post_type = 'product' AND p.post_status = 'publish'";
	if ( ! $cat ) {
		return $base;
	}
	$ids   = array_map( 'intval', array_merge( array( $cat ), get_term_children( $cat, 'product_cat' ) ) );
	$in    = implode( ',', $ids );
	return "SELECT tr.object_id FROM {$wpdb->term_relationships} tr JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
		JOIN {$wpdb->posts} p ON p.ID = tr.object_id AND p.post_type = 'product' AND p.post_status = 'publish'
		WHERE tt.taxonomy = 'product_cat' AND tt.term_id IN ({$in})";
}

/** Bir taksonominin (marka/öznitelik) bu kategorideki terimleri + ürün sayıları. */
function pm_facet_terms( string $taxonomy, int $cat, int $limit = 60 ): array {
	global $wpdb;
	return Cache::remember(
		'facet-' . $taxonomy . '-' . $cat . '-' . Cache::vary_key( array( 'products', 'terms' ) ),
		6 * HOUR_IN_SECONDS,
		static function () use ( $wpdb, $taxonomy, $cat, $limit ) {
			$sub  = pm_cat_products_sql( $cat );
			$rows = $wpdb->get_results( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare(
					"SELECT t.term_id, t.name, t.slug, COUNT(DISTINCT tr.object_id) AS c
					FROM {$wpdb->term_relationships} tr
					JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id AND tt.taxonomy = %s
					JOIN {$wpdb->terms} t ON t.term_id = tt.term_id
					WHERE tr.object_id IN ( {$sub} )
					GROUP BY t.term_id ORDER BY c DESC, t.name ASC LIMIT %d", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $sub yalnız tamsayılardan kurulur.
					$taxonomy,
					$limit
				),
				ARRAY_A
			);
			return array_map( static fn( $r ) => array( 'id' => (int) $r['term_id'], 'name' => $r['name'], 'slug' => $r['slug'], 'count' => (int) $r['c'] ), (array) $rows );
		}
	);
}

/** Fiyat aralığı (görüntülenen fiyatlar Woo lookup tablosundan). */
function pm_price_range( int $cat ): array {
	global $wpdb;
	return Cache::remember(
		'price-range-' . $cat . '-' . Cache::version( 'products' ),
		6 * HOUR_IN_SECONDS,
		static function () use ( $wpdb, $cat ) {
			$sub = pm_cat_products_sql( $cat );
			$r   = $wpdb->get_row( "SELECT MIN(min_price) mn, MAX(max_price) mx FROM {$wpdb->wc_product_meta_lookup} WHERE product_id IN ( {$sub} ) AND min_price > 0", ARRAY_A ); // phpcs:ignore
			return array( 'min' => (int) floor( (float) ( $r['mn'] ?? 0 ) ), 'max' => (int) ceil( (float) ( $r['mx'] ?? 0 ) ) );
		}
	);
}

/** Mevcut sayfa adresi + parametre değişikliği (sayfa numarası sıfırlanır). */
function pm_filter_url( array $set, array $remove = array() ): string {
	$url = remove_query_arg( array_merge( array( 'pm_partial', 'paged', 'product-page' ), $remove ) );
	$url = preg_replace( '#/page/\d+/?#', '/', $url );
	foreach ( $set as $k => $v ) {
		$url = '' === $v || array() === $v ? remove_query_arg( $k, $url ) : add_query_arg( $k, rawurlencode( is_array( $v ) ? implode( ',', $v ) : (string) $v ), $url );
	}
	return $url;
}

function pm_toggle_list_url( string $key, string $slug ): string {
	$list = pm_param_list( $key );
	$list = in_array( $slug, $list, true ) ? array_values( array_diff( $list, array( $slug ) ) ) : array_merge( $list, array( $slug ) );
	return pm_filter_url( array( $key => $list ) );
}

/** Kenar çubuğu verisi. */
function pm_filters_data(): array {
	$cat      = pm_archive_cat();
	$children = array();
	if ( $cat ) {
		foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'parent' => $cat, 'hide_empty' => true ) ) as $t ) {
			$children[] = array( 'name' => $t->name, 'url' => get_term_link( $t ), 'count' => (int) $t->count );
		}
	}
	$attrs = array();
	foreach ( wc_get_attribute_taxonomies() as $a ) {
		$tax   = wc_attribute_taxonomy_name( $a->attribute_name );
		$terms = pm_facet_terms( $tax, $cat, 40 );
		if ( count( $terms ) > 1 ) {
			$attrs[] = array( 'key' => 'filter_' . $a->attribute_name, 'label' => $a->attribute_label, 'terms' => $terms );
		}
	}
	return array(
		'cat'      => $cat,
		'children' => $children,
		'brands'   => taxonomy_exists( 'product_brand' ) ? pm_facet_terms( 'product_brand', $cat, 80 ) : array(),
		'price'    => pm_price_range( $cat ),
		'attrs'    => $attrs,
	);
}

/** Aktif filtre çipleri: [label, kaldırma URL'si]. */
function pm_active_filters(): array {
	$out = array();
	foreach ( pm_param_list( 'pm_brand' ) as $slug ) {
		$t     = get_term_by( 'slug', $slug, 'product_brand' );
		$out[] = array( 'label' => $t ? $t->name : $slug, 'url' => pm_toggle_list_url( 'pm_brand', $slug ) );
	}
	foreach ( wc_get_attribute_taxonomies() as $a ) {
		foreach ( pm_param_list( 'filter_' . $a->attribute_name ) as $slug ) {
			$t     = get_term_by( 'slug', $slug, wc_attribute_taxonomy_name( $a->attribute_name ) );
			$out[] = array( 'label' => $a->attribute_label . ': ' . ( $t ? $t->name : $slug ), 'url' => pm_toggle_list_url( 'filter_' . $a->attribute_name, $slug ) );
		}
	}
	$mn = pm_get_param( 'min_price' );
	$mx = pm_get_param( 'max_price' );
	if ( '' !== $mn || '' !== $mx ) {
		$out[] = array( 'label' => trim( ( '' !== $mn ? wp_strip_all_tags( wc_price( (float) $mn, array( 'decimals' => 0 ) ) ) : '' ) . ' – ' . ( '' !== $mx ? wp_strip_all_tags( wc_price( (float) $mx, array( 'decimals' => 0 ) ) ) : '' ) ), 'url' => pm_filter_url( array(), array( 'min_price', 'max_price' ) ) );
	}
	if ( '1' === pm_get_param( 'pm_stock' ) ) {
		$out[] = array( 'label' => 'Stokta olanlar', 'url' => pm_filter_url( array(), array( 'pm_stock' ) ) );
	}
	$quick = pm_quick_filters();
	$q     = pm_get_param( 'pm_quick' );
	if ( isset( $quick[ $q ] ) ) {
		$out[] = array( 'label' => $quick[ $q ]['label'], 'url' => pm_filter_url( array(), array( 'pm_quick' ) ) );
	}
	return $out;
}

/** Hızlı filtreler (çipler). "Kargo bedava" eşik yoksa görünmez. */
function pm_quick_filters(): array {
	$q = array(
		'sale'   => array( 'label' => 'İndirimde', 'icon' => 'discount', 'tone' => 'rose' ),
		'new'    => array( 'label' => 'Yeni gelenler', 'icon' => 'flame', 'tone' => 'amber' ),
		'stock'  => array( 'label' => 'Stokta', 'icon' => 'circle-check', 'tone' => 'mint' ),
	);
	if ( null !== Facts::get( 'ucretsiz_kargo_esigi' ) ) {
		$q['freeship'] = array( 'label' => 'Kargo bedava', 'icon' => 'truck', 'tone' => 'sky' );
	}
	return $q;
}

/**
 * Sıralama çipleri: WooCommerce'in sıralama seçenekleri (woocommerce_catalog_orderby; mağaza ayarı/eklentiler
 * değiştirirse burası da değişir), kısa etiketlerle. Etkin olan: ?orderby yoksa varsayılan sıralama.
 */
function pm_sort_chips(): array {
	$short = array(
		'menu_order' => 'Önerilen',
		'popularity' => 'Çok satanlar',
		'rating'     => 'En beğenilen',
		'date'       => 'En yeni',
		'price'      => 'Ucuzdan pahalıya',
		'price-desc' => 'Pahalıdan ucuza',
	);
	$opts = (array) apply_filters(
		'woocommerce_catalog_orderby',
		array(
			'menu_order' => '',
			'popularity' => '',
			'rating'     => '',
			'date'       => '',
			'price'      => '',
			'price-desc' => '',
		)
	);
	if ( 'no' === get_option( 'woocommerce_enable_review_rating' ) ) {
		unset( $opts['rating'] );
	}
	$default = (string) apply_filters( 'woocommerce_default_catalog_orderby', get_option( 'woocommerce_default_catalog_orderby', 'menu_order' ) );
	$cur     = (string) pm_get_param( 'orderby' );
	$cur     = '' === $cur ? $default : $cur;
	$out     = array();
	foreach ( $opts as $k => $label ) {
		$out[] = array(
			'label' => $short[ $k ] ?? wp_strip_all_tags( (string) $label ),
			'on'    => $cur === $k,
			'url'   => pm_filter_url( $k === $default ? array() : array( 'orderby' => $k ), $k === $default ? array( 'orderby' ) : array() ),
		);
	}
	return $out;
}

/** Sorguya uygulama. */
add_action(
	'woocommerce_product_query',
	static function ( WP_Query $q ) {
		$tax = (array) $q->get( 'tax_query' );
		$brands = pm_param_list( 'pm_brand' );
		if ( $brands && taxonomy_exists( 'product_brand' ) ) {
			$tax[] = array( 'taxonomy' => 'product_brand', 'field' => 'slug', 'terms' => $brands, 'operator' => 'IN' );
		}
		$quick = pm_get_param( 'pm_quick' );
		if ( '1' === pm_get_param( 'pm_stock' ) || 'stock' === $quick ) {
			$meta   = (array) $q->get( 'meta_query' );
			$meta[] = array( 'key' => '_stock_status', 'value' => 'instock' );
			$q->set( 'meta_query', $meta );
		}
		if ( 'sale' === $quick ) {
			$ids = wc_get_product_ids_on_sale();
			$q->set( 'post__in', $ids ? $ids : array( 0 ) );
		} elseif ( 'new' === $quick ) {
			$q->set( 'date_query', array( array( 'after' => '-60 days' ) ) );
		} elseif ( 'freeship' === $quick ) {
			$min = Facts::get( 'ucretsiz_kargo_esigi' );
			if ( null !== $min ) {
				$_GET['min_price'] = (string) $min; // Woo'nun kendi fiyat filtresi (lookup tablosu) uygular.
			}
		}
		$q->set( 'tax_query', $tax );
	}
);

// Sayfa başına: per_page parametresi (yalnız izinli değerler).
add_filter(
	'loop_shop_per_page',
	static function ( $n ) {
		$pp = (int) pm_get_param( 'per_page' );
		return in_array( $pp, PM_PER_PAGE, true ) ? $pp : $n;
	},
	30
);
