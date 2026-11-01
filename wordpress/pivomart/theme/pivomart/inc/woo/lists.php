<?php
/**
 * Ürün listeleri: Çok satanlar, Yeni ürünler, Fırsat ürünleri, Kampanyalar… kategori sayfası gibi çalışır
 * (soldaki filtreler, hızlı filtreler, sıralama, sayfalama). Adres: /<slug>/ (Pivomart → Ürün kartı ve liste).
 *
 * Türler:
 *  - best:     tüm ürünler, varsayılan sıralama çok satanlar
 *  - new:      tüm ürünler, varsayılan sıralama en yeni
 *  - sale:     indirimdeki ürünler
 *  - lowstock: "Son fırsatlar" — stoğu eşiğin altında kalanlar (archive.lowstock_max), en az kalan önce
 *  - bundle / freeship: yalnız "Çok Al Az Öde" ya da yalnız "Ücretsiz Kargo" ürünleri (Kampanyalar sayfasındaki kartlar)
 *  - campaign: PivoXML kampanyaları — "Çok Al Az Öde" (adet paketi teklifi, _vst_bundle) ve
 *              "Ücretsiz Kargo" (_vst_free_shipping = yes) işaretli ürünler
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** @return array<string, array{slug:string,title:string,type:string,text:string}> slug → liste */
function pm_lists(): array {
	$out = array();
	foreach ( (array) Settings::get( 'archive.lists', array() ) as $l ) {
		$slug = sanitize_title( (string) ( $l['slug'] ?? '' ) );
		$type = (string) ( $l['type'] ?? '' );
		if ( '' !== $slug && in_array( $type, array( 'best', 'new', 'sale', 'lowstock', 'campaign', 'bundle', 'freeship' ), true ) ) {
			$out[ $slug ] = array( 'slug' => $slug, 'title' => (string) ( $l['title'] ?? $slug ), 'type' => $type, 'text' => (string) ( $l['text'] ?? '' ) );
		}
	}
	return $out;
}

/** Şu anki istek bir ürün listesi mi? */
function pm_current_list(): ?array {
	$slug = (string) get_query_var( 'pm_list' );
	return '' !== $slug ? ( pm_lists()[ $slug ] ?? null ) : null;
}

/** Kampanyalı ürün kimlikleri (önbellekli). Tür: bundle | freeship | '' (ikisi). */
function pm_campaign_ids( string $kind = '' ): array {
	return Cache::remember(
		'camp-' . $kind . '-' . Cache::vary_key( array( 'products' ) ),
		HOUR_IN_SECONDS,
		static function () use ( $kind ) {
			global $wpdb;
			$ids = array();
			if ( 'freeship' !== $kind ) {
				// Yalnız gerçekten indirimli kademesi olan, açık adet paketi teklifleri.
				foreach ( $wpdb->get_results( "SELECT post_id, meta_value FROM {$wpdb->postmeta} WHERE meta_key = '_vst_bundle' AND meta_value LIKE '%\"enabled\":true%'" ) as $r ) { // phpcs:ignore WordPress.DB
					$b = json_decode( (string) $r->meta_value, true );
					foreach ( (array) ( $b['tiers'] ?? array() ) as $t ) {
						if ( (float) ( $t['compare'] ?? 0 ) > (float) ( $t['price'] ?? 0 ) || ! empty( $t['gift'] ) ) {
							$ids[] = (int) $r->post_id;
							break;
						}
					}
				}
			}
			if ( 'bundle' !== $kind ) {
				$ids = array_merge( $ids, array_map( 'intval', $wpdb->get_col( "SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key = '_vst_free_shipping' AND meta_value = 'yes'" ) ) ); // phpcs:ignore WordPress.DB
			}
			return array_values( array_unique( $ids ) );
		}
	);
}

/* ───── Adresler ───── */

add_filter( 'query_vars', static fn( $v ) => array_merge( $v, array( 'pm_list' ) ) );
function pm_lists_rewrite(): void {
	foreach ( array_keys( pm_lists() ) as $slug ) {
		add_rewrite_rule( '^' . preg_quote( $slug, '/' ) . '/page/([0-9]+)/?$', 'index.php?post_type=product&pm_list=' . $slug . '&paged=$matches[1]', 'top' );
		add_rewrite_rule( '^' . preg_quote( $slug, '/' ) . '/?$', 'index.php?post_type=product&pm_list=' . $slug, 'top' );
	}
}
add_action( 'init', 'pm_lists_rewrite' );
// Liste tanımları değişince adres kuralları yenilenir: kayıt isteğinde init eski listelerle çalıştı → yenileri de eklenir.
add_action(
	'pm_settings_saved',
	static fn() => add_action(
		'shutdown',
		static function () {
			pm_lists_rewrite();
			flush_rewrite_rules();
		}
	)
);
add_action( 'after_switch_theme', 'flush_rewrite_rules' );
// Kendini onarma: tema etkinleştirilirken WordPress kuralları temanın kodu yüklenmeden yazar; listelerin kuralı
// kayıtta yoksa (ya da liste adresleri değiştiyse) bir kez yenilenir. Yalnız tema gerçekten etkinken (önizlemede değil).
add_action(
	'init',
	static function () {
		$slugs = array_keys( pm_lists() );
		$rules = (array) get_option( 'rewrite_rules', array() );
		$sig   = md5( implode( ',', $slugs ) . '|ep:gizlilik' ); // Uç noktalar (Hesabım → Gizlilik) de bu imzaya dahil.
		if ( ! $slugs || get_option( 'stylesheet' ) !== get_stylesheet() ) {
			return;
		}
		if ( get_option( 'pm_rw_lists' ) !== $sig || ! isset( $rules[ '^' . preg_quote( $slugs[0], '/' ) . '/?$' ] ) ) {
			update_option( 'pm_rw_lists', $sig, true );
			add_action( 'shutdown', 'flush_rewrite_rules' );
		}
	},
	99
);

// Sayfalama bağlantıları liste adresinde kalsın (/cok-satanlar/page/2/).
add_filter(
	'get_pagenum_link',
	static function ( $url ) {
		$l = pm_current_list();
		if ( ! $l || false !== strpos( $url, '/' . $l['slug'] . '/' ) ) {
			return $url;
		}
		$shop = trailingslashit( (string) get_post_type_archive_link( 'product' ) );
		return str_replace( $shop, trailingslashit( home_url( $l['slug'] ) ), $url );
	}
);

/* ───── Sorgu ───── */

add_action(
	'woocommerce_product_query',
	static function ( WP_Query $q ) {
		$l = pm_current_list();
		if ( ! $l ) {
			return;
		}
		$chosen = isset( $_GET['orderby'] ) && '' !== $_GET['orderby']; // phpcs:ignore WordPress.Security.NonceVerification
		if ( 'best' === $l['type'] && ! $chosen ) {
			$q->set( 'orderby', array( 'meta_value_num' => 'DESC', 'ID' => 'DESC' ) );
			$q->set( 'meta_key', 'total_sales' );
		} elseif ( 'new' === $l['type'] && ! $chosen ) {
			$q->set( 'orderby', array( 'date' => 'DESC', 'ID' => 'DESC' ) );
		}
		$ids = null;
		if ( 'sale' === $l['type'] ) {
			$ids = wc_get_product_ids_on_sale();
		} elseif ( 'lowstock' === $l['type'] ) {
			$ids = pm_lowstock_ids();
			if ( ! $chosen ) {
				$q->set( 'orderby', 'post__in' ); // En az stoğu kalan önce.
			}
		} elseif ( 'campaign' === $l['type'] ) {
			$kind = isset( $_GET['kampanya'] ) ? sanitize_key( wp_unslash( $_GET['kampanya'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
			$ids  = pm_campaign_ids( in_array( $kind, array( 'bundle', 'freeship' ), true ) ? $kind : '' );
		} elseif ( in_array( $l['type'], array( 'bundle', 'freeship' ), true ) ) {
			$ids = pm_campaign_ids( $l['type'] );
		}
		if ( null !== $ids ) {
			$cur = (array) $q->get( 'post__in' );
			$ids = $cur ? array_values( array_intersect( $cur, $ids ) ) : $ids;
			$q->set( 'post__in', $ids ? $ids : array( 0 ) );
		}
	},
	20
);

// Filtre kenar çubuğu sayıları liste kapsamında (kampanya/indirim listesinde tüm katalog değil).
add_filter(
	'pm_scope_ids',
	static function ( $ids ) {
		$l = pm_current_list();
		if ( ! $l ) {
			return $ids;
		}
		if ( 'sale' === $l['type'] ) {
			return wc_get_product_ids_on_sale() ?: array( 0 );
		}
		if ( 'lowstock' === $l['type'] ) {
			return pm_lowstock_ids() ?: array( 0 );
		}
		if ( 'campaign' === $l['type'] ) {
			return pm_campaign_ids() ?: array( 0 );
		}
		if ( in_array( $l['type'], array( 'bundle', 'freeship' ), true ) ) {
			return pm_campaign_ids( $l['type'] ) ?: array( 0 );
		}
		return $ids;
	}
);

/* ───── Başlık, ekmek kırıntısı, açıklama ───── */

add_filter( 'woocommerce_page_title', static fn( $t ) => ( $l = pm_current_list() ) ? $l['title'] : $t );
add_filter(
	'document_title_parts',
	static function ( $parts ) {
		$l = pm_current_list();
		if ( $l ) {
			$parts['title'] = $l['title'];
		}
		return $parts;
	}
);
add_filter(
	'woocommerce_get_breadcrumb',
	static function ( $crumbs ) {
		$l = pm_current_list();
		if ( ! $l || ! $crumbs ) {
			return $crumbs;
		}
		return array( $crumbs[0], array( $l['title'], home_url( $l['slug'] . '/' ) ) );
	}
);

/** Kampanya listesinde tür çipleri (Çok Al Az Öde / Ücretsiz Kargo). */
function pm_campaign_chips(): array {
	$l = pm_current_list();
	if ( ! $l || 'campaign' !== $l['type'] ) {
		return array();
	}
	$cur  = isset( $_GET['kampanya'] ) ? sanitize_key( wp_unslash( $_GET['kampanya'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$out  = array();
	$base = array(
		''         => array( pm_txt( 'list_camp_all' ), 'discount' ),
		'bundle'   => array( pm_txt( 'list_camp_bundle' ), 'package' ),
		'freeship' => array( pm_txt( 'list_camp_freeship' ), 'truck' ),
	);
	foreach ( $base as $k => $v ) {
		if ( '' === $v[0] || ( '' !== $k && ! pm_campaign_ids( $k ) ) ) {
			continue;
		}
		$out[] = array( 'label' => $v[0], 'icon' => $v[1], 'on' => $cur === $k, 'url' => '' === $k ? pm_filter_url( array(), array( 'kampanya' ) ) : pm_filter_url( array( 'kampanya' => $k ) ) );
	}
	return count( $out ) > 1 ? $out : array();
}

// Liste açıklaması başlığın altında.
add_action(
	'woocommerce_archive_description',
	static function () {
		$l = pm_current_list();
		if ( $l && '' !== $l['text'] ) {
			echo '<p class="pm-archive__lead">' . esc_html( (string) \Pivomart\Facts::text( $l['text'] ) ) . '</p>';
		}
	},
	5
);

// SEOPress etkinse başlığı o basar: liste başlığı + site adı.
add_filter(
	'seopress_titles_title',
	static function ( $t ) {
		$l = pm_current_list();
		return $l ? $l['title'] . ' - ' . get_bloginfo( 'name' ) : $t;
	}
);
