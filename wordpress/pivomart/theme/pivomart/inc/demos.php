<?php
/**
 * Demo Kurulum: hazır tasarım varyasyonları (presets/demo-<ad>/).
 *
 * Bir demo yalnız TASARIMI kurar: renkler/köşe/genişlik, header-kart-kategori-footer stilleri, anasayfa ve footer
 * düzeni. Mağaza bilgileri, ölçüm, ödeme, üyelik, bildirim ve logo ayarlarına dokunulmaz.
 * Düzenlerdeki yer tutucular kurulum anında sitenin verisiyle dolar:
 *   "@cat1".."@cat3"   → en çok ürünlü 1./2./3. üst kategori (kimlik)
 *   "@cat1name"         → adı,  "@cat1link" → bağlantı nesnesi
 *   "@topcats:N"        → footer bağlantı listesi: ilk N kategori
 *   "@page:slug|Metin"  → sayfa varsa bağlantı (listede), yoksa öğe atlanır; "@page:slug" tek bağlantı nesnesi
 * Kurulumdan önce mevcut ayarlar + anasayfa/footer düzeni yedeklenir; "Geri al" son kurulumu geri çevirir.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Settings;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

/** Demonun kurduğu ayar yolları (başka hiçbir ayara dokunulmaz). */
const PM_DEMO_KEYS = array( 'tokens', 'header.variant', 'header.props.sticky', 'header.props.search_cats', 'header.props.cats_label', 'header.props.search_ph', 'header.props.promo', 'card.variant', 'card.second_image', 'card.show_brand', 'archive.variant', 'archive.columns', 'archive.pagination', 'archive.lists', 'footer.variant', 'announcement.variant' );

/** @return array<string, array{id:string,title:string,text:string,tokens:array,card:string,header:string}> */
function pm_demos(): array {
	$out = array();
	foreach ( glob( PM_DIR . '/presets/demo-*/demo.json' ) ?: array() as $f ) {
		$dir  = dirname( $f );
		$id   = substr( basename( $dir ), 5 );
		$meta = (array) json_decode( (string) file_get_contents( $f ), true );
		$set  = (array) json_decode( (string) file_get_contents( $dir . '/settings.json' ), true );
		$out[ $id ] = array(
			'id'     => $id,
			'title'  => (string) ( $meta['title'] ?? $id ),
			'text'   => (string) ( $meta['text'] ?? '' ),
			'order'  => (int) ( $meta['order'] ?? 99 ),
			'tokens' => (array) ( $set['tokens'] ?? array() ),
			'card'   => (string) ( $set['card']['variant'] ?? '' ),
			'header' => (string) ( $set['header']['variant'] ?? '' ),
		);
	}
	uasort( $out, static fn( $a, $b ) => $a['order'] <=> $b['order'] );
	return $out;
}

/** Sitenin en çok ürünlü üst kategorileri (yer tutucular için). */
function pm_demo_top_cats( int $n ): array {
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => $n + 1 ) );
	$out   = array();
	foreach ( is_array( $terms ) ? $terms : array() as $t ) {
		if ( 'uncategorized' !== $t->slug && 'kategorilenmemis' !== $t->slug && count( $out ) < $n ) {
			$out[] = $t;
		}
	}
	return $out;
}

/** Düzen içindeki yer tutucuları çözer. */
function pm_demo_resolve( $v ) {
	static $cats = null;
	if ( null === $cats ) {
		$cats = pm_demo_top_cats( 8 );
	}
	$link = static fn( string $url, string $label = '' ): array => array( 'url' => $url, 'label' => $label, 'new_tab' => false );
	$page = static function ( string $slug ) {
		$p = get_page_by_path( $slug );
		if ( $p && 'publish' === $p->post_status ) {
			return (string) wp_make_link_relative( get_permalink( $p ) );
		}
		if ( 'kampanyalar' === $slug && function_exists( 'pm_campaign' ) ) {
			return '/kampanyalar/';
		}
		if ( 'blog' === $slug && get_option( 'page_for_posts' ) ) {
			return (string) wp_make_link_relative( get_permalink( (int) get_option( 'page_for_posts' ) ) );
		}
		return '';
	};
	if ( is_string( $v ) ) {
		if ( preg_match( '/^@topcats:(\d+)$/', $v, $m ) ) {
			return array_map( static fn( $t ) => array( 'label' => $t->name, 'term' => (int) $t->term_id ), array_slice( $cats, 0, (int) $m[1] ) );
		}
		if ( preg_match( '/^@cat(\d)(name|link)?$/', $v, $m ) ) {
			$t = $cats[ (int) $m[1] - 1 ] ?? null;
			if ( ! $t ) {
				return 'link' === ( $m[2] ?? '' ) ? $link( '/' ) : ( 'name' === ( $m[2] ?? '' ) ? 'Öne çıkan ürünler' : 0 );
			}
			if ( 'name' === ( $m[2] ?? '' ) ) {
				return $t->name;
			}
			if ( 'link' === ( $m[2] ?? '' ) ) {
				return $link( (string) wp_make_link_relative( (string) get_term_link( $t ) ) );
			}
			return (int) $t->term_id;
		}
		if ( preg_match( '/^@page:([a-z0-9-]+)$/', $v, $m ) ) {
			return $link( $page( $m[1] ) ?: '/' );
		}
		return $v;
	}
	if ( ! is_array( $v ) ) {
		return $v;
	}
	$list = array_is_list( $v );
	$out  = array();
	foreach ( $v as $k => $x ) {
		if ( is_string( $x ) && preg_match( '/^@page:([a-z0-9-]+)\|(.+)$/', $x, $m ) ) {
			$url = $page( $m[1] );
			if ( '' !== $url ) {
				$out[] = array( 'label' => $m[2], 'link' => $link( $url ) ); // Sayfa yoksa bağlantı eklenmez.
			}
			continue;
		}
		$r = pm_demo_resolve( $x );
		if ( $list ) {
			$out[] = $r;
		} else {
			$out[ $k ] = $r;
		}
	}
	// Kategori kaynağı çözülemediyse (sitede kategori yok) çok satanlara dön.
	if ( isset( $out['type'], $out['term'] ) && 'category' === $out['type'] && ! $out['term'] ) {
		$out = array( 'type' => 'best_selling', 'limit' => $out['limit'] ?? 12 );
	}
	return $out;
}

/**
 * Demoyu kurar. $parts: design, home, footer.
 *
 * @return string '' ya da hata metni.
 */
function pm_demo_apply( string $id, array $parts = array( 'design', 'home', 'footer' ) ): string {
	$dir = PM_DIR . '/presets/demo-' . sanitize_key( $id );
	if ( ! is_file( $dir . '/demo.json' ) ) {
		return 'Demo bulunamadı.';
	}
	$saved = (array) get_option( Settings::OPTION, array() );
	update_option(
		'pm_demo_backup',
		array(
			'time'     => time(),
			'demo'     => $id,
			'settings' => $saved,
			'home'     => Slots::get( 'home' ),
			'footer'   => Slots::get( 'footer' ),
		),
		false
	);
	if ( in_array( 'design', $parts, true ) ) {
		$demo = (array) json_decode( (string) file_get_contents( $dir . '/settings.json' ), true );
		foreach ( PM_DEMO_KEYS as $path ) {
			$val = pm_get_path_any( $demo, $path );
			if ( null !== $val ) {
				pm_set_path_any( $saved, $path, $val );
			}
		}
		Settings::save( $saved );
	}
	foreach ( array( 'home', 'footer' ) as $slot ) {
		$file = $dir . '/layouts/' . $slot . '.json';
		if ( in_array( $slot, $parts, true ) && is_file( $file ) ) {
			$layout = pm_demo_resolve( (array) json_decode( (string) file_get_contents( $file ), true ) );
			Slots::save( $slot, $layout, 'Demo: ' . $id . ' — ' . $slot );
		}
	}
	update_option( 'pm_demo_current', $id, false );
	Cache::bump( 'settings' );
	do_action( 'litespeed_purge_all' );
	return '';
}

/** Son kurulumdan önceki hale döner. */
function pm_demo_undo(): string {
	$b = get_option( 'pm_demo_backup' );
	if ( ! is_array( $b ) ) {
		return 'Geri alınacak bir kurulum yok.';
	}
	Settings::save( (array) $b['settings'] );
	foreach ( array( 'home', 'footer' ) as $slot ) {
		if ( ! empty( $b[ $slot ] ) ) {
			Slots::save( $slot, (array) $b[ $slot ], 'Geri alındı — ' . $slot );
		}
	}
	delete_option( 'pm_demo_backup' );
	delete_option( 'pm_demo_current' );
	Cache::bump( 'settings' );
	do_action( 'litespeed_purge_all' );
	return '';
}

function pm_get_path_any( array $a, string $path ) {
	foreach ( explode( '.', $path ) as $p ) {
		if ( ! is_array( $a ) || ! array_key_exists( $p, $a ) ) {
			return null;
		}
		$a = $a[ $p ];
	}
	return $a;
}

function pm_set_path_any( array &$a, string $path, $value ): void {
	$ref = &$a;
	foreach ( explode( '.', $path ) as $p ) {
		if ( ! isset( $ref[ $p ] ) || ! is_array( $ref[ $p ] ) ) {
			$ref[ $p ] = array();
		}
		$ref = &$ref[ $p ];
	}
	$ref = $value;
}
