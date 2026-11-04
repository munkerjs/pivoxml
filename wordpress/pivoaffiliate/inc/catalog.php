<?php
/**
 * Katalog yardımcıları (1.2.0): kategori ağacı (header "Tüm Kategoriler" + kategoriler dizini), marka/platform
 * listeleri (süzgeç + ana sayfa marka şeridi), liste süzgeçleri/sıralama (pre_get_posts) ve önbellek nesli.
 *
 * Önbellek: transient anahtarları `pa_cache_ver` nesliyle kurulur; ürün kaydı ya da kategori değişince nesil artar
 * (eski anahtarlar kendiliğinden süresi dolar). Süzgeç parametreleri: `marka`, `platform`, `sirala` (new|old|az).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Önbellek nesli. */
function pa_cache_ver(): int {
	return max( 1, (int) get_option( 'pa_cache_ver', 1 ) );
}

function pa_cache_bump(): void {
	update_option( 'pa_cache_ver', pa_cache_ver() + 1, true );
}

foreach ( array( 'created_product_cat', 'edited_product_cat', 'delete_product_cat', 'save_post_product', 'deleted_post' ) as $pa_hook ) {
	add_action( $pa_hook, 'pa_cache_bump' );
}

/**
 * Ürün kategorisi ağacı: [ {id, name, url, count, thumb, children: [ {id, name, url, count} ]} ] — üst kategoriler ürün
 * sayısına göre, alt kategoriler ada göre. Varsayılan "Kategorisiz" ve boş kategoriler hariç.
 */
/** Tema önbellek süresi (saniye; `cache.ttl` saat). */
function pa_cache_ttl(): int {
	return max( 1, min( 72, (int) pa_opt( 'cache.ttl', 12 ) ) ) * HOUR_IN_SECONDS;
}

// Panel "Önbelleği temizle" (`cache.flush` damgası) ya da kategori/ürün ayarı değişince tema önbellek nesli artar.
add_action(
	'pa_settings_saved',
	static function ( array $saved ) {
		if ( array_intersect( $saved, array( 'cache.flush', 'cache.ttl' ) ) ) {
			pa_cache_bump();
			if ( function_exists( 'wp_cache_flush' ) ) {
				wp_cache_flush();
			}
		}
	}
);

function pa_cat_tree(): array {
	if ( ! taxonomy_exists( 'product_cat' ) ) {
		return array();
	}
	$key  = 'pa_cat_tree3_' . pa_cache_ver();
	$tree = get_transient( $key );
	if ( is_array( $tree ) ) {
		return $tree;
	}
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => true, 'exclude' => array( (int) get_option( 'default_product_cat' ) ) ) );
	$by    = array();
	foreach ( is_array( $terms ) ? $terms : array() as $t ) {
		if ( $t instanceof WP_Term ) {
			$by[ (int) $t->parent ][] = $t;
		}
	}
	$node = static function ( WP_Term $t ): array {
		$link = get_term_link( $t );
		return array(
			'id'    => (int) $t->term_id,
			'slug'  => $t->slug,
			'name'  => $t->name,
			'url'   => is_wp_error( $link ) ? '' : (string) $link,
			'count' => (int) $t->count,
			'thumb' => (int) get_term_meta( $t->term_id, 'thumbnail_id', true ) ?: pa_cat_product_thumb( (int) $t->term_id ),
		);
	};
	$tree = array();
	$top  = $by[0] ?? array();
	usort( $top, static fn( $a, $b ) => $b->count <=> $a->count );
	foreach ( $top as $t ) {
		$n             = $node( $t );
		$kids          = $by[ (int) $t->term_id ] ?? array();
		usort( $kids, static fn( $a, $b ) => strcasecmp( $a->name, $b->name ) );
		$n['children'] = array_map( $node, $kids );
		$tree[]        = $n;
	}
	set_transient( $key, $tree, pa_cache_ttl() );
	return $tree;
}

/** Kategori görseli yoksa: o kategorideki en yeni görselli incelemenin görseli (vitrin kutuları boş kalmasın). */
function pa_cat_product_thumb( int $term_id ): int {
	$q = new WP_Query(
		array(
			'post_type'      => 'product',
			'post_status'    => 'publish',
			'posts_per_page' => 1,
			'fields'         => 'ids',
			'no_found_rows'  => true,
			'meta_key'       => '_thumbnail_id', // phpcs:ignore WordPress.DB.SlowDBQuery
			'tax_query'      => array( array( 'taxonomy' => 'product_cat', 'field' => 'term_id', 'terms' => $term_id ) ), // phpcs:ignore WordPress.DB.SlowDBQuery
		)
	);
	return $q->posts ? (int) get_post_thumbnail_id( (int) $q->posts[0] ) : 0;
}

/** Tüm kategoriler sayfası: "Tüm kategoriler" şablonlu sayfa, yoksa ürünler sayfası (başında dizin gösterir). */
function pa_categories_url(): string {
	$key = 'pa_cats_page_' . pa_cache_ver();
	$id  = get_transient( $key );
	if ( false === $id ) {
		$pages = get_posts( array( 'post_type' => 'page', 'post_status' => 'publish', 'numberposts' => 1, 'fields' => 'ids', 'meta_key' => '_wp_page_template', 'meta_value' => 'template-categories.php' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		$id    = $pages ? (int) $pages[0] : 0;
		set_transient( $key, $id, pa_cache_ttl() );
	}
	return $id ? (string) get_permalink( (int) $id ) : pa_shop_url();
}

/**
 * Bir meta anahtarının yayındaki ürünlerdeki değerleri + sayıları (isteğe bağlı kategori ve alt kategorileri içinde).
 *
 * @return array<int, array{name:string, count:int}>
 */
function pa_meta_facet( string $meta_key, int $term_id = 0, int $limit = 30 ): array {
	global $wpdb;
	$key = 'pa_facet_' . md5( $meta_key . '|' . $term_id . '|' . $limit ) . '_' . pa_cache_ver();
	$out = get_transient( $key );
	if ( is_array( $out ) ) {
		return $out;
	}
	$join  = '';
	$where = '';
	if ( $term_id > 0 ) {
		$ids   = array_map( 'intval', array_merge( array( $term_id ), (array) get_term_children( $term_id, 'product_cat' ) ) );
		$tt    = array_filter( array_map( static fn( $i ) => (int) ( get_term( $i, 'product_cat' )->term_taxonomy_id ?? 0 ), $ids ) );
		$join  = " INNER JOIN {$wpdb->term_relationships} tr ON tr.object_id = p.ID ";
		$where = $tt ? ' AND tr.term_taxonomy_id IN (' . implode( ',', $tt ) . ') ' : ' AND 1=0 ';
	}
	// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- tablo adları ve tamsayı listesi; değer prepare ile.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT pm.meta_value AS name, COUNT(DISTINCT p.ID) AS c FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id {$join} WHERE pm.meta_key = %s AND pm.meta_value <> '' AND p.post_type = 'product' AND p.post_status = 'publish' {$where} GROUP BY pm.meta_value ORDER BY c DESC, pm.meta_value ASC LIMIT %d", $meta_key, $limit ) );
	$out  = array();
	foreach ( (array) $rows as $r ) {
		$n = trim( wp_strip_all_tags( (string) $r->name ) );
		if ( '' !== $n && strlen( $n ) <= 80 ) {
			$out[] = array( 'name' => $n, 'count' => (int) $r->c );
		}
	}
	set_transient( $key, $out, pa_cache_ttl() );
	return $out;
}

/** Etkin süzgeçler (GET; temizlenmiş). */
function pa_active_filters(): array {
	$g    = static fn( string $k ) => isset( $_GET[ $k ] ) && is_scalar( $_GET[ $k ] ) ? sanitize_text_field( wp_unslash( (string) $_GET[ $k ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$sort = $g( 'sirala' );
	return array(
		'marka'    => mb_substr( $g( 'marka' ), 0, 80 ),
		'platform' => sanitize_key( $g( 'platform' ) ),
		'sirala'   => in_array( $sort, array( 'new', 'old', 'az' ), true ) ? $sort : '',
	);
}

/** Süzgeç/sıralama bağlantısı (diğer parametreler korunur, sayfa sıfırlanır). */
function pa_filter_url( array $set ): string {
	$base = remove_query_arg( array( 'paged' ), (string) get_pagenum_link( 1, false ) );
	$args = array_merge( array_filter( pa_active_filters() ), $set );
	$base = remove_query_arg( array( 'marka', 'platform', 'sirala' ), $base );
	return add_query_arg( array_map( 'rawurlencode', array_filter( $args, static fn( $v ) => '' !== $v ) ), $base );
}

// Ürün listelerinde süzgeç + sıralama (ana sorgu; kategori, etiket, ürünler sayfası, arama).
add_action(
	'pre_get_posts',
	static function ( WP_Query $q ) {
		if ( is_admin() || ! $q->is_main_query() ) {
			return;
		}
		$is_list = $q->is_search() || $q->is_post_type_archive( 'product' ) || $q->is_tax( array( 'product_cat', 'product_tag' ) );
		if ( ! $is_list ) {
			return;
		}
		$f    = pa_active_filters();
		$meta = (array) $q->get( 'meta_query' );
		if ( '' !== $f['marka'] ) {
			$meta[] = array( 'key' => '_vst_brand', 'value' => $f['marka'] );
		}
		if ( '' !== $f['platform'] ) {
			$meta[] = array( 'key' => '_pa_platform', 'value' => $f['platform'] );
		}
		if ( count( $meta ) > count( (array) $q->get( 'meta_query' ) ) ) {
			$q->set( 'meta_query', $meta );
			if ( $q->is_search() ) {
				$q->set( 'post_type', array( 'product' ) );
			}
		}
		if ( 'old' === $f['sirala'] ) {
			$q->set( 'orderby', 'date' );
			$q->set( 'order', 'ASC' );
		} elseif ( 'az' === $f['sirala'] ) {
			$q->set( 'orderby', 'title' );
			$q->set( 'order', 'ASC' );
		} elseif ( 'new' === $f['sirala'] ) {
			$q->set( 'orderby', 'date' );
			$q->set( 'order', 'DESC' );
		}
	},
	30
);

// Süzgeçli/sıralı liste kopyaları dizine girmesin (canonical zaten süzgeçsiz adres).
add_filter(
	'wp_robots',
	static function ( array $r ) {
		if ( array_filter( pa_active_filters() ) ) {
			$r['noindex'] = true;
			$r['follow']  = true;
		}
		return $r;
	},
	30
);

/**
 * Yuvarlak kategori şeridi (liste sayfalarının başı): alt kategoriler (kategori sayfasında) ya da üst kategoriler. Görsel =
 * kategori görseli ya da kategorideki bir incelemenin görseli. Dekoratif gezinme; başlık etiketi yok.
 */
function pa_cat_circles( ?WP_Term $term ): void {
	$items = array();
	foreach ( pa_cat_tree() as $c ) {
		if ( ! $term ) {
			$items[] = $c;
		} elseif ( $c['id'] === (int) $term->term_id ) {
			$items = $c['children'];
		}
	}
	if ( count( $items ) < 2 ) {
		return;
	}
	echo '<nav class="pa-circles" aria-label="' . esc_attr( $term ? pa_t( 'subcategories' ) : pa_t( 'categories' ) ) . '"><ul>';
	foreach ( array_slice( $items, 0, 12 ) as $c ) {
		echo '<li><a href="' . esc_url( $c['url'] ) . '"><span class="pa-circles__img">';
		echo ! empty( $c['thumb'] ) ? wp_get_attachment_image( (int) $c['thumb'], 'woocommerce_thumbnail', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '120px' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput
		echo '</span><span class="pa-circles__n">' . esc_html( $c['name'] ) . '</span></a></li>';
	}
	echo '</ul></nav>';
}

/** Kategoriler dizini: üst kategori kartı (görsel, ad, inceleme sayısı) + alt kategori bağlantıları. */
function pa_category_directory( string $heading_tag = 'h2', int $max_children = 6 ): void {
	$tree = pa_cat_tree();
	if ( ! $tree ) {
		return;
	}
	echo '<ul class="pa-dir">';
	foreach ( $tree as $c ) {
		echo '<li class="pa-dir__item"><a class="pa-dir__media" href="' . esc_url( $c['url'] ) . '" tabindex="-1" aria-hidden="true">';
		echo $c['thumb'] ? wp_get_attachment_image( $c['thumb'], 'woocommerce_thumbnail', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput
		echo '</a><div class="pa-dir__body"><' . tag_escape( $heading_tag ) . ' class="pa-dir__t"><a href="' . esc_url( $c['url'] ) . '">' . esc_html( $c['name'] ) . '</a></' . tag_escape( $heading_tag ) . '>';
		echo '<p class="pa-dir__n">' . esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $c['count'] ) ) ) ) . '</p>';
		if ( $c['children'] ) {
			echo '<ul class="pa-dir__subs">';
			foreach ( array_slice( $c['children'], 0, $max_children ) as $s ) {
				echo '<li><a href="' . esc_url( $s['url'] ) . '">' . esc_html( $s['name'] ) . ' <span>(' . esc_html( number_format_i18n( $s['count'] ) ) . ')</span></a></li>';
			}
			if ( count( $c['children'] ) > $max_children ) {
				echo '<li><a class="pa-dir__more" href="' . esc_url( $c['url'] ) . '">' . esc_html( pa_t( 'more_count', array( 'sayi' => (string) ( count( $c['children'] ) - $max_children ) ) ) ) . '</a></li>';
			}
			echo '</ul>';
		}
		echo '</div></li>';
	}
	echo '</ul>';
}

/**
 * Liste kenar çubuğu: alt kategoriler (ya da üst kategoriler), markalar, platformlar. Etkin süzgeç vurgulu, temizle bağlantısı.
 */
function pa_list_sidebar( ?WP_Term $term ): void {
	if ( ! pa_opt( 'archive.sidebar', true ) ) {
		return;
	}
	$f      = pa_active_filters();
	$tid    = $term instanceof WP_Term && 'product_cat' === $term->taxonomy ? (int) $term->term_id : 0;
	$cats   = array();
	foreach ( pa_cat_tree() as $c ) {
		if ( 0 === $tid ) {
			$cats[] = $c;
		} elseif ( $c['id'] === $tid ) {
			$cats = $c['children'];
		} else {
			foreach ( $c['children'] as $s ) {
				if ( $s['id'] === $tid ) {
					$cats = array( $c );
				}
			}
		}
	}
	$brands = pa_meta_facet( '_vst_brand', $tid, 20 );
	$plats  = pa_meta_facet( '_pa_platform', $tid, 10 );
	if ( ! $cats && count( $brands ) < 2 && count( $plats ) < 2 ) {
		return;
	}
	?>
	<aside class="pa-side pa-tabbox" id="pa-side" aria-label="<?php echo esc_attr( pa_t( 'filter_title' ) ); ?>">
		<p class="pa-tabbox__tab"><?php echo pa_icon( 'adjustments' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'filter_title' ) ); ?></p>
		<div class="pa-tabbox__body">
		<?php if ( '' !== $f['marka'] || '' !== $f['platform'] ) : ?>
			<a class="pa-side__clear" href="<?php echo esc_url( pa_filter_url( array( 'marka' => '', 'platform' => '' ) ) ); ?>"><?php echo pa_icon( 'x' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'filter_clear' ) ); ?></a>
		<?php endif; ?>
		<?php if ( $cats ) : ?>
			<div class="pa-side__box">
				<p class="pa-side__h"><?php echo esc_html( $tid ? pa_t( 'subcategories' ) : pa_t( 'all_categories' ) ); ?></p>
				<ul class="pa-side__list">
					<?php foreach ( array_slice( $cats, 0, 30 ) as $c ) : ?>
						<li><a href="<?php echo esc_url( $c['url'] ); ?>"><span class="pa-side__box-ic" aria-hidden="true"></span><span><?php echo esc_html( $c['name'] ); ?></span><span class="pa-side__n"><?php echo esc_html( number_format_i18n( $c['count'] ) ); ?></span></a></li>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>
		<?php foreach ( array( array( 'marka', 'filter_brands', $brands ), array( 'platform', 'filter_platforms', $plats ) ) as list( $pa_k, $pa_label, $pa_items ) ) : ?>
			<?php if ( count( $pa_items ) >= 2 || '' !== $f[ $pa_k ] ) : ?>
				<div class="pa-side__box">
					<p class="pa-side__h"><?php echo esc_html( pa_t( $pa_label ) ); ?></p>
					<ul class="pa-side__list">
						<?php foreach ( $pa_items as $pa_it ) : ?>
							<?php
							$pa_val = 'platform' === $pa_k ? sanitize_key( $pa_it['name'] ) : $pa_it['name'];
							$pa_on  = $f[ $pa_k ] === $pa_val;
							$pa_nm  = 'platform' === $pa_k ? ( pa_platforms()[ $pa_val ]['name'] ?? ucfirst( $pa_val ) ) : $pa_it['name'];
							?>
							<li><a class="<?php echo $pa_on ? 'is-on' : ''; ?>" href="<?php echo esc_url( pa_filter_url( array( $pa_k => $pa_on ? '' : $pa_val ) ) ); ?>" rel="nofollow"<?php echo $pa_on ? ' aria-current="true"' : ''; ?>><span class="pa-side__box-ic" aria-hidden="true"></span><span><?php echo esc_html( $pa_nm ); ?></span><span class="pa-side__n"><?php echo esc_html( number_format_i18n( $pa_it['count'] ) ); ?></span></a></li>
						<?php endforeach; ?>
					</ul>
				</div>
			<?php endif; ?>
		<?php endforeach; ?>
		</div>
	</aside>
	<?php
}

/** Liste araç çubuğu: sonuç sayısı, sıralama, ızgara/liste görünümü. */
function pa_list_toolbar( int $found ): void {
	$f    = pa_active_filters();
	$opts = array( 'new' => 'sort_new', 'old' => 'sort_old', 'az' => 'sort_az' );
	?>
	<div class="pa-tools">
		<p class="pa-tools__n"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $found ) ) ) ); ?></p>
		<?php if ( pa_opt( 'archive.sidebar', true ) ) : ?>
			<a class="pa-tools__filter" href="#pa-side"><?php echo pa_icon( 'filter' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'filter_title' ) ); ?></a>
		<?php endif; ?>
		<nav class="pa-tools__sort" aria-label="<?php echo esc_attr( pa_t( 'sort_label' ) ); ?>">
			<span><?php echo esc_html( pa_t( 'sort_label' ) ); ?>:</span>
			<?php foreach ( $opts as $k => $label ) : ?>
				<?php $on = $f['sirala'] === $k || ( '' === $f['sirala'] && 'new' === $k ); ?>
				<a href="<?php echo esc_url( pa_filter_url( array( 'sirala' => 'new' === $k ? '' : $k ) ) ); ?>" rel="nofollow"<?php echo $on ? ' class="is-on" aria-current="true"' : ''; ?>><?php echo esc_html( pa_t( $label ) ); ?></a>
			<?php endforeach; ?>
		</nav>
		<div class="pa-tools__view" role="group">
			<button type="button" data-pa-view="grid" aria-pressed="false"><?php echo pa_icon( 'layout-grid' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'view_grid' ) ); ?></span></button>
			<button type="button" data-pa-view="list" aria-pressed="false"><?php echo pa_icon( 'list' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'view_list' ) ); ?></span></button>
		</div>
	</div>
	<?php
}
