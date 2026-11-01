<?php
/**
 * Dahili SEO (PivoXML Mağaza Kurucu ile gelir): başlık, meta açıklama, robots, canonical (arşivler), Open Graph / Twitter
 * kartı ve anasayfada Organization JSON-LD. Sitede Rank Math / SeoPress / Yoast / AIOSEO varsa HİÇBİR ŞEY basılmaz.
 *
 * Kaynak sırası — başlık: _pm_seo_title → WordPress. Açıklama: _pm_seo_desc → ürün kısa açıklaması / özet / terim açıklaması /
 * liste metni / site sloganı. Değerler sayfa (post meta) ve kategori/marka (term meta) üzerindedir; PivoXML eklentisinin
 * /seo-meta ucu ('pivomart' arka ucu) yazar. Ürün JSON-LD'si PivoXML eklentisinde, Breadcrumb WooCommerce'te — burada yok.
 *
 * @package Pivomart
 */

use Pivomart\Seo;

defined( 'ABSPATH' ) || exit;

/** Harici SEO eklentisi etkin mi (o zaman tema geri çekilir). */
function pm_seo_external(): bool {
	return defined( 'RANK_MATH_VERSION' ) || defined( 'SEOPRESS_VERSION' ) || defined( 'WPSEO_VERSION' ) || defined( 'AIOSEO_VERSION' );
}

/** Sorgulanan nesnenin SEO meta değeri (post ya da terim). */
function pm_seo_meta( string $key ): string {
	if ( is_front_page() && 'page' === get_option( 'show_on_front' ) ) {
		return (string) get_post_meta( (int) get_option( 'page_on_front' ), $key, true );
	}
	if ( function_exists( 'is_shop' ) && is_shop() ) {
		return (string) get_post_meta( (int) wc_get_page_id( 'shop' ), $key, true );
	}
	if ( is_singular() ) {
		return (string) get_post_meta( (int) get_queried_object_id(), $key, true );
	}
	if ( is_category() || is_tag() || is_tax() ) {
		return (string) get_term_meta( (int) get_queried_object_id(), $key, true );
	}
	return '';
}

/** Meta açıklama (boş olabilir). */
function pm_seo_description(): string {
	$own = pm_seo_meta( '_pm_seo_desc' );
	if ( '' !== $own ) {
		return Seo::clip( $own );
	}
	if ( function_exists( 'pm_current_list' ) && ( $l = pm_current_list() ) && '' !== $l['text'] ) {
		return Seo::clip( $l['text'] );
	}
	if ( is_front_page() ) {
		return Seo::clip( (string) get_bloginfo( 'description' ) );
	}
	if ( is_singular( 'product' ) ) {
		$p = get_post( (int) get_queried_object_id() );
		return $p ? Seo::clip( '' !== $p->post_excerpt ? $p->post_excerpt : $p->post_content ) : '';
	}
	if ( is_singular() ) {
		$p = get_post( (int) get_queried_object_id() );
		return $p ? Seo::clip( '' !== $p->post_excerpt ? $p->post_excerpt : (string) strip_shortcodes( $p->post_content ) ) : '';
	}
	if ( is_category() || is_tag() || is_tax() ) {
		return Seo::clip( (string) term_description() );
	}
	return '';
}

/** Paylaşım görseli: _pm_seo_image → öne çıkan / ürün görseli → kategori küçük resmi → site simgesi. */
function pm_seo_image(): string {
	$id = (int) pm_seo_meta( '_pm_seo_image' );
	if ( ! $id && is_singular() ) {
		$id = (int) get_post_thumbnail_id( (int) get_queried_object_id() );
	}
	if ( ! $id && ( is_tax() || is_category() ) ) {
		$id = (int) get_term_meta( (int) get_queried_object_id(), 'thumbnail_id', true );
	}
	if ( ! $id ) {
		$id = (int) get_option( 'site_icon' );
	}
	$src = $id ? wp_get_attachment_image_url( $id, 'large' ) : '';
	return $src ? (string) $src : '';
}

/** Arşivlerin canonical adresi (WordPress yalnız tekil içerikte basar). */
function pm_seo_canonical(): string {
	if ( is_category() || is_tag() || is_tax() ) {
		$u = get_term_link( get_queried_object() );
		if ( is_wp_error( $u ) ) {
			return '';
		}
		$paged = (int) get_query_var( 'paged' );
		return $paged > 1 ? (string) trailingslashit( $u ) . user_trailingslashit( 'page/' . $paged, 'paged' ) : (string) $u;
	}
	if ( function_exists( 'pm_current_list' ) && ( $l = pm_current_list() ) ) {
		return home_url( '/' . $l['slug'] . '/' );
	}
	if ( function_exists( 'is_shop' ) && is_shop() ) {
		return (string) get_permalink( (int) wc_get_page_id( 'shop' ) );
	}
	return '';
}

add_action(
	'after_setup_theme',
	static function () {
		if ( pm_seo_external() ) {
			return;
		}
		add_filter(
			'pre_get_document_title',
			static function ( $title ) {
				$own = pm_seo_meta( '_pm_seo_title' );
				return '' !== $own ? wp_strip_all_tags( $own ) : $title;
			},
			20
		);
		add_filter(
			'wp_robots',
			static function ( array $r ) {
				if ( '1' === pm_seo_meta( '_pm_seo_noindex' ) || is_search() ) {
					$r['noindex'] = true;
					$r['follow']  = true;
				}
				return $r;
			}
		);
		add_action( 'wp_head', 'pm_seo_head', 2 );
	},
	20
);

/** <head> etiketleri. */
function pm_seo_head(): void {
	if ( is_admin() || is_feed() || is_404() ) {
		return;
	}
	$desc  = pm_seo_description();
	$title = wp_get_document_title();
	$ogt   = pm_seo_meta( '_pm_seo_og_title' );
	$ogd   = pm_seo_meta( '_pm_seo_og_desc' );
	$url   = is_singular() ? (string) get_permalink( (int) get_queried_object_id() ) : pm_seo_canonical();
	$img   = pm_seo_image();
	if ( '' !== $desc ) {
		echo '<meta name="description" content="' . esc_attr( $desc ) . '">' . "\n";
	}
	$canon = pm_seo_canonical();
	if ( '' !== $canon ) {
		echo '<link rel="canonical" href="' . esc_url( $canon ) . '">' . "\n";
	}
	$og = array(
		'og:locale'    => (string) get_locale(),
		'og:type'      => is_singular( 'product' ) ? 'product' : ( is_singular( 'post' ) ? 'article' : 'website' ),
		'og:site_name' => (string) get_bloginfo( 'name' ),
		'og:title'     => '' !== $ogt ? $ogt : $title,
		'og:description' => '' !== $ogd ? Seo::clip( $ogd, 200 ) : $desc,
		'og:url'       => '' !== $url ? $url : home_url( add_query_arg( array() ) ),
		'og:image'     => $img,
	);
	foreach ( $og as $k => $v ) {
		if ( '' !== (string) $v ) {
			echo '<meta property="' . esc_attr( $k ) . '" content="' . esc_attr( (string) $v ) . '">' . "\n";
		}
	}
	echo '<meta name="twitter:card" content="' . ( $img ? 'summary_large_image' : 'summary' ) . '">' . "\n";
	if ( is_front_page() ) {
		$f    = class_exists( '\Pivomart\Facts' ) ? \Pivomart\Facts::all() : array();
		$logo = (int) get_theme_mod( 'custom_logo' ) ?: (int) \Pivomart\Settings::get( 'brand.logo', 0 );
		$same = array_map( static fn( $s ) => (string) ( $s['url']['url'] ?? ( is_string( $s['url'] ?? null ) ? $s['url'] : '' ) ), (array) \Pivomart\Settings::get( 'footer.props.social', array() ) );
		$org  = Seo::organization( $f, array( 'name' => (string) get_bloginfo( 'name' ), 'url' => home_url( '/' ), 'logo' => $logo ? (string) wp_get_attachment_image_url( $logo, 'full' ) : '', 'same_as' => $same ) );
		echo '<script type="application/ld+json">' . wp_json_encode( $org, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- JSON_HEX_TAG ile güvenli.
	}
}
