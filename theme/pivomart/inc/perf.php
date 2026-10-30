<?php
/**
 * Ön yüz hız ayarları (PageSpeed: "oluşturmayı engelleyen kaynaklar").
 * - <head>'e kuyruklanan tüm betikler (jQuery ve bağımlıları dahil) sayfanın sonuna taşınır: ilk boyama JS beklemez.
 *   Başlıkta jQuery kullanan satır içi betik olursa pm_head_scripts filtresiyle o tutamaç başlıkta bırakılır.
 * - Yalnız açılır pencere/kayan kutu çizen eklenti stilleri (pm_async_styles) beklemeden yüklenir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'wp_enqueue_scripts',
	static function () {
		if ( is_admin() || is_customize_preview() ) {
			return;
		}
		$ws   = wp_scripts();
		$keep = (array) apply_filters( 'pm_head_scripts', array() );
		$seen = array();
		$move = static function ( string $h ) use ( &$move, &$seen, $ws, $keep ) {
			if ( isset( $seen[ $h ] ) || in_array( $h, $keep, true ) || empty( $ws->registered[ $h ] ) ) {
				return;
			}
			$seen[ $h ] = true;
			$ws->add_data( $h, 'group', 1 );
			foreach ( (array) $ws->registered[ $h ]->deps as $d ) {
				$move( $d );
			}
		};
		foreach ( $ws->queue as $h ) {
			$move( $h );
		}
	},
	PHP_INT_MAX
);

add_filter(
	'style_loader_tag',
	static function ( $tag, $handle ) {
		$async = (array) apply_filters( 'pm_async_styles', array( 'vst-live-design', 'vst-live' ) );
		if ( is_admin() || ! in_array( $handle, $async, true ) || false !== strpos( $tag, 'onload=' ) ) {
			return $tag;
		}
		$lazy = preg_replace( '/\smedia=([\'"])all\1/', ' media="print" onload="this.media=\'all\'"', $tag, 1 );
		return $lazy === $tag ? $tag : $lazy . '<noscript>' . $tag . '</noscript>';
	},
	10,
	2
);

/*
 * Yeni yüklenen (PivoXML'in XML'den indirdiği dahil) JPEG/PNG görsellerin küçük boyutları WebP üretilir:
 * aynı kalitede ~%30 daha küçük dosya. Sunucu WebP desteklemiyorsa dokunulmaz. Orijinal dosya korunur.
 * Kapatmak için: add_filter( 'pm_webp_subsizes', '__return_false' ).
 */
add_filter(
	'image_editor_output_format',
	static function ( $formats ) {
		if ( ! apply_filters( 'pm_webp_subsizes', true ) || ! wp_image_editor_supports( array( 'mime_type' => 'image/webp' ) ) ) {
			return $formats;
		}
		$formats['image/jpeg'] = 'image/webp';
		$formats['image/png']  = 'image/webp';
		return $formats;
	}
);

/* ───── Sayfa geçişleri: WordPress'in yerleşik "speculation rules" altyapısı (6.8+) ─────
 * Varsayılan WordPress ayarı "temkinli": yalnız tıklama anında. Tema "fareyle üzerine gelince" (moderate) yapar;
 * Pivomart → Hız'dan önceden indir / önceden çiz / kapalı. Sepet, ödeme, hesap, favoriler ve sepete ekle bağlantıları
 * hiç önceden açılmaz (çekirdek ayrıca sorgu dizgili ve rel=nofollow bağlantıları zaten dışlar). */
add_filter(
	'wp_speculation_rules_configuration',
	static function ( $config ) {
		$mode = (string) \Pivomart\Settings::get( 'perf.speculation', 'prefetch' );
		if ( 'off' === $mode || ! is_array( $config ) ) {
			return $config;
		}
		return array( 'mode' => 'prerender' === $mode ? 'prerender' : 'prefetch', 'eagerness' => 'moderate' );
	}
);
add_filter(
	'wp_speculation_rules_href_exclude_paths',
	static function ( $paths ) {
		if ( ! function_exists( 'wc_get_page_id' ) ) {
			return $paths;
		}
		$ids = array( wc_get_page_id( 'cart' ), wc_get_page_id( 'checkout' ), wc_get_page_id( 'myaccount' ) );
		if ( function_exists( 'pm_wishlist_page' ) && pm_wishlist_page() ) {
			$ids[] = pm_wishlist_page()->ID;
		}
		foreach ( $ids as $id ) {
			$path = $id > 0 ? wp_parse_url( (string) get_permalink( $id ), PHP_URL_PATH ) : '';
			if ( $path ) {
				$paths[] = untrailingslashit( $path ) . '/*';
				$paths[] = untrailingslashit( $path );
			}
		}
		$paths[] = '/*add-to-cart=*';
		return array_values( array_unique( $paths ) );
	}
);

/* ───── En önemli görselin ön yüklemesi (LCP) ─────
 * Tarayıcı görseli HTML'i okurken değil, <head>'deyken öğrenir; tembel yükleme eklentisi görseli gizlese bile.
 * Ana sayfa: düzenin ilk bileşeni (görselli banner ya da slider'ın ilk slaytı). Ürün: galerinin ana görseli.
 * Kategori/arama/liste: ilk ürün kartının görseli. */
function pm_lcp_preload_tags(): string {
	$tag = static function ( int $id, string $size, string $sizes, string $media = '' ): string {
		$src = wp_get_attachment_image_src( $id, $size );
		if ( ! $src ) {
			return '';
		}
		$set = (string) wp_get_attachment_image_srcset( $id, $size );
		return '<link rel="preload" as="image" fetchpriority="high" href="' . esc_url( $src[0] ) . '"' . ( $set ? ' imagesrcset="' . esc_attr( $set ) . '" imagesizes="' . esc_attr( $sizes ) . '"' : '' ) . ( $media ? ' media="' . esc_attr( $media ) . '"' : '' ) . ">\n";
	};
	if ( is_front_page() && class_exists( 'Pivomart\\Slots' ) ) {
		$l  = \Pivomart\Slots::get( 'home' );
		$it = $l['sections'][0]['items'][0] ?? null;
		$p  = is_array( $it ) ? (array) ( $it['p'] ?? array() ) : array();
		if ( 'promo-banner' === ( $it['c'] ?? '' ) && ! empty( $p['image'] ) ) {
			$d = (int) $p['image'];
			$m = (int) ( $p['image_mobile'] ?? 0 );
		} elseif ( 'hero-slider' === ( $it['c'] ?? '' ) && ! empty( $p['slides'][0]['image'] ) ) {
			$d = (int) $p['slides'][0]['image'];
			$m = (int) ( $p['slides'][0]['image_mobile'] ?? 0 );
		} else {
			return '';
		}
		return $m ? $tag( $m, 'large', '100vw', '(max-width: 767.98px)' ) . $tag( $d, 'full', '(min-width: 1600px) 1560px, 100vw', '(min-width: 768px)' ) : $tag( $d, 'full', '(min-width: 1600px) 1560px, 100vw' );
	}
	if ( function_exists( 'is_product' ) && is_product() ) {
		$pr = wc_get_product( get_queried_object_id() );
		return $pr && $pr->get_image_id() ? $tag( (int) $pr->get_image_id(), 'woocommerce_single', '(min-width:1024px) 600px, 100vw' ) : '';
	}
	if ( function_exists( 'is_shop' ) && ( is_shop() || is_product_taxonomy() || ( is_search() && 'product' === get_query_var( 'post_type' ) ) || ( function_exists( 'pm_current_list' ) && pm_current_list() ) ) ) {
		global $wp_query;
		$first = $wp_query->posts[0] ?? null;
		$img   = $first ? (int) get_post_thumbnail_id( $first ) : 0;
		return $img ? $tag( $img, PM_IMG, '(min-width:1280px) 300px, (min-width:768px) 30vw, 46vw' ) : '';
	}
	return '';
}
add_action(
	'wp_head',
	static function () {
		if ( ! is_admin() ) {
			echo pm_lcp_preload_tags(); // phpcs:ignore WordPress.Security.EscapeOutput -- esc_url/esc_attr ile kurulur.
		}
	},
	2
);

