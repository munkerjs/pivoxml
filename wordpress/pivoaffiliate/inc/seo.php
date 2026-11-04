<?php
/**
 * Dahili SEO: başlık, meta açıklama, robots, canonical (arşivler), Open Graph / Twitter kartı ve yapısal veri.
 * Sitede Rank Math / SeoPress / Yoast / AIOSEO varsa başlık/açıklama/OG ve sayfa JSON-LD'si basılmaz (eklenti yönetir).
 *
 * Meta anahtarları PivoXML sözleşmesidir (eklentinin /seo-meta ucu 'pivomart' arka ucu ve affiliate yayını yazar):
 * `_pm_seo_title`, `_pm_seo_desc`, `_pm_seo_noindex`, `_pm_seo_og_title`, `_pm_seo_og_desc`, `_pm_seo_image` (post ve term).
 * Ürün sayfası yapısal verisi: Article (inceleme) + about → Product — fiyat (offers) / puan YOK (güvenli mod).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

function pa_seo_external(): bool {
	return defined( 'RANK_MATH_VERSION' ) || defined( 'SEOPRESS_VERSION' ) || defined( 'WPSEO_VERSION' ) || defined( 'AIOSEO_VERSION' );
}

/** Sorgulanan nesnenin SEO meta değeri (sayfa/yazı/ürün ya da kategori/etiket). */
function pa_seo_meta( string $key ): string {
	if ( is_front_page() && 'page' === get_option( 'show_on_front' ) ) {
		return (string) get_post_meta( (int) get_option( 'page_on_front' ), $key, true );
	}
	if ( is_home() && (int) get_option( 'page_for_posts' ) ) {
		return (string) get_post_meta( (int) get_option( 'page_for_posts' ), $key, true );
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

/** Meta açıklama. */
function pa_seo_description(): string {
	$own = pa_seo_meta( '_pm_seo_desc' );
	if ( '' !== $own ) {
		return pa_clip( $own );
	}
	if ( is_front_page() ) {
		$t = (string) pa_opt( 'home.hero_text', '' );
		return pa_clip( '' !== $t ? $t : (string) get_bloginfo( 'description' ) );
	}
	if ( is_singular( 'product' ) ) {
		$d = pa_product_data( (int) get_queried_object_id() );
		if ( '' !== $d['verdict'] ) {
			return pa_clip( $d['verdict'] );
		}
	}
	if ( is_singular() ) {
		$p = get_post( (int) get_queried_object_id() );
		return $p ? pa_clip( '' !== $p->post_excerpt ? $p->post_excerpt : (string) strip_shortcodes( $p->post_content ) ) : '';
	}
	if ( is_category() || is_tag() || is_tax() ) {
		return pa_clip( (string) term_description() );
	}
	return '';
}

/** Paylaşım görseli. */
function pa_seo_image(): string {
	$id = (int) pa_seo_meta( '_pm_seo_image' );
	if ( ! $id && is_singular() ) {
		$id = (int) get_post_thumbnail_id( (int) get_queried_object_id() );
	}
	if ( ! $id && ( is_tax() || is_category() ) ) {
		$id = (int) get_term_meta( (int) get_queried_object_id(), 'thumbnail_id', true );
	}
	if ( ! $id ) {
		$id = (int) get_theme_mod( 'custom_logo' ) ?: (int) get_option( 'site_icon' );
	}
	$src = $id ? wp_get_attachment_image_url( $id, 'large' ) : '';
	return $src ? (string) $src : '';
}

/** Arşiv canonical adresi (WordPress yalnız tekil içerikte basar). */
function pa_seo_canonical(): string {
	if ( is_category() || is_tag() || is_tax() ) {
		$u = get_term_link( get_queried_object() );
		if ( is_wp_error( $u ) ) {
			return '';
		}
		$paged = (int) get_query_var( 'paged' );
		return $paged > 1 ? trailingslashit( (string) $u ) . user_trailingslashit( 'page/' . $paged, 'paged' ) : (string) $u;
	}
	if ( function_exists( 'is_shop' ) && is_shop() ) {
		return pa_shop_url();
	}
	if ( is_home() && ! is_front_page() ) {
		return pa_blog_url();
	}
	return '';
}

add_action(
	'after_setup_theme',
	static function () {
		if ( pa_seo_external() ) {
			return;
		}
		add_filter(
			'pre_get_document_title',
			static function ( $title ) {
				$own = pa_seo_meta( '_pm_seo_title' );
				return '' !== $own ? wp_strip_all_tags( $own ) : $title;
			},
			20
		);
		add_filter(
			'wp_robots',
			static function ( array $r ) {
				if ( '1' === pa_seo_meta( '_pm_seo_noindex' ) || is_search() || is_404() ) {
					$r['noindex'] = true;
					$r['follow']  = true;
				}
				$r['max-image-preview'] = 'large';
				return $r;
			}
		);
		add_action( 'wp_head', 'pa_seo_head', 2 );
	}
);

/** <head> SEO etiketleri. */
function pa_seo_head(): void {
	$desc  = pa_seo_description();
	$canon = pa_seo_canonical();
	$img   = pa_seo_image();
	$title = pa_seo_meta( '_pm_seo_og_title' );
	$title = '' !== $title ? $title : wp_get_document_title();
	$odesc = pa_seo_meta( '_pm_seo_og_desc' );
	$odesc = '' !== $odesc ? pa_clip( $odesc ) : $desc;
	$url   = '' !== $canon ? $canon : ( is_singular() ? (string) get_permalink() : home_url( add_query_arg( array() ) ) );
	if ( '' !== $desc ) {
		echo '<meta name="description" content="' . esc_attr( $desc ) . '">' . "\n";
	}
	if ( '' !== $canon ) {
		echo '<link rel="canonical" href="' . esc_url( $canon ) . '">' . "\n";
	}
	$og = array(
		'og:type'        => is_singular( array( 'post', 'product' ) ) ? 'article' : 'website',
		'og:site_name'   => get_bloginfo( 'name' ),
		'og:title'       => $title,
		'og:description' => $odesc,
		'og:url'         => is_singular() ? (string) get_permalink() : $url,
		'og:image'       => $img,
		'og:locale'      => (string) get_locale(),
	);
	foreach ( $og as $k => $v ) {
		if ( '' !== $v ) {
			echo '<meta property="' . esc_attr( $k ) . '" content="' . esc_attr( $v ) . '">' . "\n";
		}
	}
	echo '<meta name="twitter:card" content="' . ( '' !== $img ? 'summary_large_image' : 'summary' ) . '">' . "\n";
	pa_seo_jsonld();
}

/** Sayfa türüne göre yapısal veri (FAQ ve Breadcrumb görünür bölümle birlikte gövdede basılır). */
function pa_seo_jsonld(): void {
	$site = (string) pa_opt( 'store.name', '' );
	$site = '' !== $site ? $site : get_bloginfo( 'name' );
	$logo = (int) get_theme_mod( 'custom_logo' );
	$logo = $logo ? (string) wp_get_attachment_image_url( $logo, 'medium' ) : '';
	$logo = '' !== $logo ? $logo : (string) pa_opt( 'store.logo', '' );
	if ( is_front_page() ) {
		// Kuruluş (Mağaza bilgileri + footer'daki sosyal hesaplar) — yalnız dolu alanlar.
		$same = array();
		foreach ( array( 'facebook', 'instagram', 'x', 'youtube', 'pinterest', 'tiktok' ) as $k ) {
			$u = (string) pa_opt( 'footer.' . $k, '' );
			if ( str_starts_with( $u, 'https://' ) ) {
				$same[] = $u;
			}
		}
		pa_print_jsonld(
			array_filter(
				array(
					'@context'  => 'https://schema.org',
					'@type'     => 'Organization',
					'name'      => $site,
					'url'       => home_url( '/' ),
					'logo'      => '' !== $logo ? $logo : null,
					'email'     => (string) pa_opt( 'store.email', '' ) ?: null,
					'telephone' => (string) pa_opt( 'store.phone', '' ) ?: null,
					'address'   => (string) pa_opt( 'store.address', '' ) ?: null,
					'sameAs'    => $same ?: null,
				)
			)
		);
		pa_print_jsonld(
			array(
				'@context'        => 'https://schema.org',
				'@type'           => 'WebSite',
				'name'            => $site,
				'url'             => home_url( '/' ),
				'potentialAction' => array(
					'@type'       => 'SearchAction',
					'target'      => home_url( '/?s={search_term_string}' ),
					'query-input' => 'required name=search_term_string',
				),
			)
		);
		return;
	}
	if ( ! is_singular( array( 'product', 'post' ) ) ) {
		return;
	}
	$id     = (int) get_queried_object_id();
	$post   = get_post( $id );
	$images = array();
	if ( is_singular( 'product' ) ) {
		$d = pa_product_data( $id );
		foreach ( array_slice( array_merge( array( $d['image_id'] ), $d['gallery'] ), 0, 4 ) as $iid ) {
			$u = $iid ? wp_get_attachment_image_url( (int) $iid, 'large' ) : '';
			if ( $u ) {
				$images[] = (string) $u;
			}
		}
		$data = pa_jsonld_review(
			array(
				'url'         => (string) get_permalink( $id ),
				'headline'    => $d['name'],
				'description' => pa_seo_description(),
				'images'      => $images,
				'published'   => get_post_time( 'c', true, $post ),
				'modified'    => '' !== $d['updated'] ? $d['updated'] : get_post_modified_time( 'c', true, $post ),
				'site'        => $site,
				'logo'        => $logo,
				'product'     => array( 'name' => $d['name'], 'brand' => $d['brand'], 'sku' => $d['asin'] ),
				'specs'       => $d['specs'],
			)
		);
	} else {
		$img  = get_the_post_thumbnail_url( $id, 'large' );
		$data = pa_jsonld_review(
			array(
				'url'         => (string) get_permalink( $id ),
				'headline'    => get_the_title( $id ),
				'description' => pa_seo_description(),
				'images'      => $img ? array( $img ) : array(),
				'published'   => get_post_time( 'c', true, $post ),
				'modified'    => get_post_modified_time( 'c', true, $post ),
				'site'        => $site,
				'logo'        => $logo,
			)
		);
		$data['@type'] = 'BlogPosting';
		unset( $data['about'] );
	}
	pa_print_jsonld( $data );
}
