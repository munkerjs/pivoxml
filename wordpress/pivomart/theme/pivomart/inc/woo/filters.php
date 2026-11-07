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

/** Önbellek anahtarına liste kapsamı (aynı kategori/mağaza, farklı liste → farklı sayılar). */
function pm_scope_key(): string {
	$scope = apply_filters( 'pm_scope_ids', null );
	$oos = 'yes' === get_option( 'woocommerce_hide_out_of_stock_items' ) ? 'h-' : '';
	return $oos . ( is_array( $scope ) ? substr( md5( implode( ',', $scope ) ), 0, 8 ) . '-' : '' );
}

/** Kategori + alt kategorilerindeki yayımlanmış ürünlerin SQL alt sorgusu. */
function pm_cat_products_sql( int $cat ): string {
	global $wpdb;
	// Liste sayfaları (kampanya/indirim) kapsamı daraltabilir: filtre sayıları yalnız o ürünlerden.
	$scope = apply_filters( 'pm_scope_ids', null );
	$only  = is_array( $scope ) ? ' AND p.ID IN (' . implode( ',', array_map( 'intval', $scope ?: array( 0 ) ) ) . ')' : '';
	// Stokta olmayanlar listede gizleniyorsa sayılara da girmesin (filtre "12" deyip 3 ürün göstermesin).
	if ( 'yes' === get_option( 'woocommerce_hide_out_of_stock_items' ) ) {
		$only .= " AND p.ID NOT IN (SELECT product_id FROM {$wpdb->wc_product_meta_lookup} WHERE stock_status = 'outofstock')";
	}
	$base  = "SELECT p.ID FROM {$wpdb->posts} p WHERE p.post_type = 'product' AND p.post_status = 'publish'{$only}";
	if ( ! $cat ) {
		return $base;
	}
	// Aynı adresli (slug) kopya kategoriler: WordPress sayfada hepsinin ürünlerini gösterir, sayılar da hepsinden olmalı.
	$term  = get_term( $cat, 'product_cat' );
	$roots = $term instanceof WP_Term ? get_terms( array( 'taxonomy' => 'product_cat', 'slug' => $term->slug, 'fields' => 'ids', 'hide_empty' => false ) ) : array();
	$ids   = array();
	foreach ( array_unique( array_merge( array( $cat ), is_array( $roots ) ? $roots : array() ) ) as $root ) {
		$ids = array_merge( $ids, array( (int) $root ), array_map( 'intval', get_term_children( (int) $root, 'product_cat' ) ) );
	}
	$ids   = array_unique( $ids );
	$in    = implode( ',', $ids );
	return "SELECT tr.object_id FROM {$wpdb->term_relationships} tr JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
		JOIN {$wpdb->posts} p ON p.ID = tr.object_id AND p.post_type = 'product' AND p.post_status = 'publish'
		WHERE tt.taxonomy = 'product_cat' AND tt.term_id IN ({$in}){$only}";
}

/** Bir taksonominin (marka/öznitelik) bu kategorideki terimleri + ürün sayıları. */
function pm_facet_terms( string $taxonomy, int $cat, int $limit = 60 ): array {
	global $wpdb;
	return Cache::remember(
		'facet-' . $taxonomy . '-' . $cat . '-' . pm_scope_key() . Cache::vary_key( array( 'products', 'terms' ) ),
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
		'price-range-' . $cat . '-' . pm_scope_key() . Cache::version( 'products' ),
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
			// hide_empty ham sayıya bakar (gizli/stoksuz ürünler dahil); Woo'nun görünür sayısı 0 ise çip boş sayfaya götürür.
			if ( (int) $t->count < 1 ) {
				continue;
			}
			$children[] = array( 'name' => $t->name, 'url' => get_term_link( $t ), 'count' => (int) $t->count );
		}
	} elseif ( taxonomy_exists( 'product_brand' ) && is_tax( 'product_brand' ) ) {
		// Marka sayfası: bu markanın ürünlerinin bulunduğu kategoriler (sayılar önbellekli tek sorgu; bağlantı o kategoride
		// yalnız bu markayı gösterir).
		$brand = get_queried_object();
		$skip  = (int) get_option( 'default_product_cat' );
		foreach ( pm_facet_terms( 'product_cat', 0, 60 ) as $t ) {
			$link = $t['id'] !== $skip ? get_term_link( $t['id'], 'product_cat' ) : '';
			if ( $link && ! is_wp_error( $link ) ) {
				$children[] = array( 'name' => $t['name'], 'url' => add_query_arg( 'pm_brand', $brand->slug, $link ), 'count' => $t['count'] );
			}
		}
	}
	// Kategori bağlamı olmayan mağaza/liste sayfalarında (Yeni ürünler, Çok satanlar…) kategori filtresi: seçince
	// aynı listede kalır (pm_cat). Aramada sayılar sonuçlardan değil tüm katalogdan olacağı için gösterilmez.
	$cats = array();
	if ( ! $cat && ! is_tax() && ! is_search() ) {
		$skip = (int) get_option( 'default_product_cat' );
		foreach ( pm_facet_terms( 'product_cat', 0, 40 ) as $t ) {
			if ( $t['id'] !== $skip ) {
				$cats[] = $t;
			}
		}
	}
	$brands = taxonomy_exists( 'product_brand' ) ? pm_facet_terms( 'product_brand', $cat, 80 ) : array();
	$attrs  = array();
	$brandy = (bool) $brands; // Marka zaten varsa "Marka/Markalar/Brand" öznitelikleri ikinci-üçüncü marka kutusu olmasın.
	foreach ( wc_get_attribute_taxonomies() as $a ) {
		$is_brand = (bool) preg_match( '/^(marka|markalar|brand|brands|üretici|uretici)$/iu', trim( (string) $a->attribute_label ) ) || (bool) preg_match( '/^(marka|markalar|brand|brands|uretici)$/', (string) $a->attribute_name );
		if ( $is_brand && $brandy ) {
			continue;
		}
		$tax   = wc_attribute_taxonomy_name( $a->attribute_name );
		$terms = pm_facet_terms( $tax, $cat, 40 );
		if ( count( $terms ) > 1 ) {
			$attrs[] = array( 'key' => 'filter_' . $a->attribute_name, 'label' => $a->attribute_label, 'terms' => $terms );
			$brandy  = $brandy || $is_brand;
		}
	}
	return array(
		'cat'      => $cat,
		'children' => $children,
		'cats'     => $cats,
		'brands'   => $brands,
		'price'    => pm_price_range( $cat ),
		'attrs'    => $attrs,
	);
}

/** Aktif filtre çipleri: [label, kaldırma URL'si]. */
function pm_active_filters(): array {
	$out = array();
	foreach ( pm_param_list( 'pm_cat' ) as $slug ) {
		$t     = get_term_by( 'slug', $slug, 'product_cat' );
		$out[] = array( 'label' => $t ? $t->name : $slug, 'url' => pm_toggle_list_url( 'pm_cat', $slug ) );
	}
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
		$out[] = array( 'label' => pm_txt( 'cat_active_stock' ), 'url' => pm_filter_url( array(), array( 'pm_stock' ) ) );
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
		'sale'   => array( 'label' => pm_txt( 'cat_quick_sale' ), 'icon' => 'discount', 'tone' => 'rose' ),
		'new'    => array( 'label' => pm_txt( 'cat_quick_new' ), 'icon' => 'flame', 'tone' => 'amber' ),
		'stock'  => array( 'label' => pm_txt( 'cat_quick_stock' ), 'icon' => 'circle-check', 'tone' => 'mint' ),
	);
	if ( null !== Facts::get( 'ucretsiz_kargo_esigi' ) ) {
		$q['freeship'] = array( 'label' => pm_txt( 'cat_quick_freeship' ), 'icon' => 'truck', 'tone' => 'sky' );
	}
	return array_filter( $q, static fn( $x ) => '' !== $x['label'] ); // Panelde boş bırakılan çip gösterilmez.
}

/**
 * Hızlı çiplerin bu sayfada (kategori + liste kapsamı) en az bir ürünü var mı? Ürünü olmayan çip gösterilmez
 * (tıklayınca boş sonuç). Seçili çip her zaman kalır (kaldırılabilsin).
 */
function pm_quick_available( int $cat ): array {
	global $wpdb;
	return (array) Cache::remember(
		'quick-' . $cat . '-' . pm_scope_key() . Cache::version( 'products' ),
		6 * HOUR_IN_SECONDS,
		static function () use ( $wpdb, $cat ) {
			$sub  = pm_cat_products_sql( $cat ); // Yalnız tamsayılardan kurulur.
			$lk   = $wpdb->wc_product_meta_lookup;
			$sale = array_map( 'intval', wc_get_product_ids_on_sale() );
			$min  = Facts::get( 'ucretsiz_kargo_esigi' );
			// phpcs:disable WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$out = array(
				'sale'  => $sale ? (bool) $wpdb->get_var( "SELECT 1 FROM {$wpdb->posts} WHERE ID IN ( {$sub} ) AND ID IN (" . implode( ',', $sale ) . ') LIMIT 1' ) : false,
				'new'   => (bool) $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM {$wpdb->posts} WHERE ID IN ( {$sub} ) AND post_date > %s LIMIT 1", wp_date( 'Y-m-d H:i:s', time() - 60 * DAY_IN_SECONDS ) ) ),
				'stock' => (bool) $wpdb->get_var( "SELECT 1 FROM {$lk} WHERE product_id IN ( {$sub} ) AND stock_status = 'instock' LIMIT 1" ),
			);
			if ( null !== $min ) {
				$out['freeship'] = (bool) $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM {$lk} WHERE product_id IN ( {$sub} ) AND max_price >= %f LIMIT 1", (float) $min ) );
			}
			// phpcs:enable
			return $out;
		}
	);
}

/** Araç çubuğundaki çipler: ürünü olanlar + seçili olan. */
function pm_quick_shown(): array {
	$has = pm_quick_available( pm_archive_cat() );
	$on  = pm_get_param( 'pm_quick' );
	return array_filter( pm_quick_filters(), static fn( $q, $k ) => $k === $on || ! empty( $has[ $k ] ), ARRAY_FILTER_USE_BOTH );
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
		$cats = pm_param_list( 'pm_cat' );
		if ( $cats ) {
			$tax[] = array( 'taxonomy' => 'product_cat', 'field' => 'slug', 'terms' => $cats, 'operator' => 'IN', 'include_children' => true );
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

/*
 * Stokta olmayan ürünler (Pivomart → Ürün kartı ve liste). Boş = WooCommerce'in "Stokta olmayanları gizle"
 * ayarı aynen geçerli. Seçilirse ön yüzde o ayarın yerine geçer: "Gizle" / "Normal göster" / "Listenin sonuna at"
 * (kategori/arama/mağaza listelerinde stoktakiler önde; seçili sıralama kendi içinde korunur).
 */
add_filter(
	'option_woocommerce_hide_out_of_stock_items',
	static function ( $v ) {
		$mode = (string) \Pivomart\Settings::get( 'archive.oos', '' );
		return is_admin() || '' === $mode ? $v : ( 'hide' === $mode ? 'yes' : 'no' );
	}
);
add_filter(
	'posts_clauses',
	static function ( $c, $q ) {
		if ( is_admin() || ! $q->is_main_query() || 'last' !== \Pivomart\Settings::get( 'archive.oos', '' ) ) {
			return $c;
		}
		if ( ! ( $q->is_post_type_archive( 'product' ) || $q->is_tax( get_object_taxonomies( 'product' ) ) || ( $q->is_search() && 'product' === $q->get( 'post_type' ) ) ) ) {
			return $c;
		}
		global $wpdb;
		if ( false === strpos( $c['join'], 'pm_oos' ) ) {
			$c['join'] .= " LEFT JOIN {$wpdb->wc_product_meta_lookup} pm_oos ON pm_oos.product_id = {$wpdb->posts}.ID ";
		}
		$c['orderby'] = "( pm_oos.stock_status = 'outofstock' ) ASC" . ( $c['orderby'] ? ', ' . $c['orderby'] : '' );
		return $c;
	},
	2000,
	2
);

// Fotoğrafı olmayan ürünler sona (kategori/arama/mağaza/liste sayfaları); seçili sıralama kendi içinde korunur.
add_filter(
	'posts_clauses',
	static function ( $c, $q ) {
		if ( is_admin() || ! $q->is_main_query() || ! function_exists( 'pm_noimg_last' ) || ! pm_noimg_last() ) {
			return $c;
		}
		if ( ! ( $q->is_post_type_archive( 'product' ) || $q->is_tax( get_object_taxonomies( 'product' ) ) || ( $q->is_search() && 'product' === $q->get( 'post_type' ) ) ) ) {
			return $c;
		}
		global $wpdb;
		if ( false === strpos( $c['join'], 'pm_img' ) ) {
			$c['join'] .= " LEFT JOIN {$wpdb->postmeta} pm_img ON pm_img.post_id = {$wpdb->posts}.ID AND pm_img.meta_key = '_thumbnail_id' ";
		}
		$c['orderby'] = "( pm_img.meta_value IS NULL OR pm_img.meta_value IN ( '', '0' ) ) ASC" . ( $c['orderby'] ? ', ' . $c['orderby'] : '' );
		return $c;
	},
	1999,
	2
);

// Marka sayfası: filtre sayıları yalnız o markanın ürünlerinden (başka marka seçip boş sonuç alınmasın; marka filtresi
// tek seçenek kalınca kendiliğinden gizlenir, fiyat/öznitelik seçenekleri de bu markada gerçekten olanlar).
add_filter(
	'pm_scope_ids',
	static function ( $ids ) {
		if ( null !== $ids || ! taxonomy_exists( 'product_brand' ) || ! is_tax( 'product_brand' ) ) {
			return $ids;
		}
		static $mem = null;
		if ( null === $mem ) {
			$t   = get_queried_object();
			$mem = $t instanceof WP_Term ? array_map( 'intval', (array) get_objects_in_term( $t->term_id, 'product_brand' ) ) : array();
			$mem = $mem ?: array( 0 );
		}
		return $mem;
	}
);

// Sonuçsuz ürün araması: öneri vitrinlerinin varlıkları başlıktan önce bilinsin.
add_filter( 'pm_request_components', static fn( array $ids ) => ( is_search() || is_product_taxonomy() ) && ! have_posts() ? array_merge( $ids, array( 'product-showcase', 'product-card' ) ) : $ids );

// Filtre adresleri taranmasın (site "arama motorlarından gizli" ise WordPress'in kendi çıktısına dokunulmaz).
add_filter(
	'robots_txt',
	static fn( $txt, $public ) => $public ? \Pivomart\Seo::robots_txt( (string) $txt ) : $txt,
	99,
	2
);

// LiteSpeed robots.txt'yi 7 gün önbellekliyor; kural değişikliği botlara gecikmeden ulaşsın.
add_action(
	'do_robotstxt',
	static function () {
		do_action( 'litespeed_control_set_nocache', 'pivomart robots.txt' );
	}
);

// Güncellemeden önce önbelleğe alınmış eski robots.txt bir kez atılır. CLI'da başlık gitmez, sonraki web isteğine kalır.
add_action(
	'wp_loaded',
	static function () {
		if ( get_option( 'pm_robots_nocache' ) || ( defined( 'WP_CLI' ) && WP_CLI ) || ! has_action( 'litespeed_purge_url' ) ) {
			return;
		}
		update_option( 'pm_robots_nocache', 1, true );
		do_action( 'litespeed_purge_url', '/robots.txt' );
	}
);
