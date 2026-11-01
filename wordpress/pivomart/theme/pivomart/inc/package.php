<?php
/**
 * PivoXML Mağaza Kurucu paketi: tek seferde ayar + metin + düzen + menü + site kimliği kurulumu.
 *
 * Paket: {
 *   settings: { "tokens.primary": "#…", … }   (yönetim şeması + ek tasarım ayarları; iç içe de olur)
 *   texts:    { "<metin anahtarı>": "…" }
 *   layouts:  { "home": düzen, "footer": düzen, "page:@<slug>": düzen }
 *   menus:    [ { location, name, items: [ { title, url? | page? | cat? | brand? | list?, children?: [] } ] } ]
 *   site:     { name?, tagline?, icon?: "@img:<ref>" }
 *   images:   { "<ref>": "https://…" | <ek kimliği> }   (adres medya kütüphanesine indirilir — aynı adres tekrar indirilmez; sayı = bu sitedeki ek)
 * }
 * Önce TAMAMI doğrulanır: bilinmeyen ayar yolu, geçersiz seçim/renk, gizli alan, kayıtsız menü konumu ya da doğrulamada
 * düşen bileşen = hata → hiçbir şey yazılmaz. Başvurular (bkz. Pivomart\Package) ve demo yer tutucuları çözülür;
 * bulunamayanlar rapora (missing) yazılır ama kurulumu durdurmaz.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Layout;
use Pivomart\Package;
use Pivomart\Registry;
use Pivomart\Schema;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

/** Paket en çok bu kadar görsel indirir (istek süresi). */
const PM_PKG_MAX_IMAGES = 40;

/** Yönetim şeması + panel yardımcıları (normalde yalnız yönetim ekranında yüklenir). */
function pm_package_load_admin(): void {
	if ( ! function_exists( 'pm_admin_schema' ) ) {
		require_once PM_DIR . '/inc/admin/settings.php';
	}
	if ( ! function_exists( 'pm_panel_extra_schema' ) ) {
		require_once PM_DIR . '/inc/admin/panel.php';
	}
}

/**
 * Hazır şablonlar (demo-* + lider): kimlik, başlık, açıklama, ayarlar ve anasayfa/footer düzenleri — panel AI'a temel verir.
 *
 * @return array<int,array{id:string,title:string,text:string,settings:array,layouts:array}>
 */
function pm_package_presets(): array {
	$out = array();
	foreach ( glob( PM_DIR . '/presets/*/settings.json' ) ?: array() as $f ) {
		$dir  = dirname( $f );
		$name = basename( $dir );
		$id   = 0 === strpos( $name, 'demo-' ) ? substr( $name, 5 ) : $name;
		$meta = is_file( $dir . '/demo.json' ) ? (array) json_decode( (string) file_get_contents( $dir . '/demo.json' ), true ) : array();
		$lay  = array();
		foreach ( array( 'home', 'footer' ) as $slot ) {
			if ( is_file( $dir . '/layouts/' . $slot . '.json' ) ) {
				$lay[ $slot ] = (array) json_decode( (string) file_get_contents( $dir . '/layouts/' . $slot . '.json' ), true );
			}
		}
		$out[] = array(
			'id'       => $id,
			'title'    => (string) ( $meta['title'] ?? ( 'lider' === $id ? 'Lider yapısı (kırtasiye, çok kategorili)' : $id ) ),
			'text'     => (string) ( $meta['text'] ?? '' ),
			'order'    => (int) ( $meta['order'] ?? 50 ),
			'settings' => (array) json_decode( (string) file_get_contents( $f ), true ),
			'layouts'  => $lay,
		);
	}
	usort( $out, static fn( $a, $b ) => $a['order'] <=> $b['order'] );
	return $out;
}

/** Yerleştirilebilir bileşenlerin kataloğu (panel AI'ı ve sihirbaz alan formları): kimlik, varyantlar, alanlar. */
function pm_package_components(): array {
	$out = array();
	foreach ( Registry::all() as $id => $c ) {
		if ( in_array( $c['category'] ?? '', array( 'system', 'header' ), true ) ) {
			continue;
		}
		$out[] = array(
			'id'       => $id,
			'title'    => (string) ( $c['title'] ?? $id ),
			'category' => (string) ( $c['category'] ?? '' ),
			'variants' => array_values( array_map( static fn( $v ) => (string) $v['id'], (array) ( $c['variants'] ?? array() ) ) ),
			'fields'   => (array) ( $c['fields'] ?? array() ),
		);
	}
	return $out;
}

/** Görselleri indirir (aynı adres daha önce indirildiyse o ek kullanılır). @return array<string,int> ref → ek kimliği */
function pm_package_images( array $images, array &$warn ): array {
	if ( ! function_exists( 'media_sideload_image' ) ) {
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
	}
	$out = array();
	$n   = 0;
	foreach ( $images as $ref => $url ) {
		$ref = (string) $ref;
		// Zaten bu sitenin medya kütüphanesinde olan görsel (ör. PivoXML AI görseli): ek kimliği doğrudan.
		if ( is_int( $url ) || ( is_string( $url ) && ctype_digit( $url ) ) ) {
			if ( preg_match( '/^[A-Za-z0-9._-]{1,60}$/', $ref ) && 'attachment' === get_post_type( (int) $url ) ) {
				$out[ $ref ] = (int) $url;
			} else {
				$warn[] = 'Görsel atlandı (ek bulunamadı): ' . $ref;
			}
			continue;
		}
		$url = esc_url_raw( (string) $url );
		if ( ! preg_match( '/^[A-Za-z0-9._-]{1,60}$/', $ref ) || ! preg_match( '#^https?://#i', $url ) ) {
			$warn[] = 'Görsel atlandı (geçersiz): ' . $ref;
			continue;
		}
		$key = md5( $url );
		$hit = get_posts( array( 'post_type' => 'attachment', 'post_status' => 'inherit', 'posts_per_page' => 1, 'fields' => 'ids', 'meta_key' => '_pm_pkg_src', 'meta_value' => $key ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		if ( $hit ) {
			$out[ $ref ] = (int) $hit[0];
			continue;
		}
		if ( ++$n > PM_PKG_MAX_IMAGES ) {
			$warn[] = 'Görsel sınırı aşıldı, atlandı: ' . $ref;
			continue;
		}
		$id = media_sideload_image( $url, 0, null, 'id' );
		if ( is_wp_error( $id ) ) {
			$warn[] = 'Görsel indirilemedi (' . $ref . '): ' . $id->get_error_message();
			continue;
		}
		update_post_meta( (int) $id, '_pm_pkg_src', $key );
		$out[ $ref ] = (int) $id;
	}
	return $out;
}

/** Başvuru çözücüsü: Package::resolve için. */
function pm_package_resolver( array $imgs ): callable {
	$tax  = array( 'cat' => 'product_cat', 'brand' => 'product_brand', 'tag' => 'product_tag', 'catlink' => 'product_cat', 'brandlink' => 'product_brand' );
	$rel  = static fn( $u ) => is_string( $u ) && '' !== $u ? (string) wp_make_link_relative( $u ) : null;
	$page = static function ( string $slug ) {
		$p = get_page_by_path( $slug );
		return $p instanceof WP_Post && 'publish' === $p->post_status ? $p : null;
	};
	return static function ( string $kind, string $key ) use ( $imgs, $tax, $rel, $page ) {
		switch ( $kind ) {
			case 'img':
				return $imgs[ $key ] ?? null;
			case 'cat':
			case 'brand':
			case 'tag':
			case 'catlink':
			case 'brandlink':
				if ( ! taxonomy_exists( $tax[ $kind ] ) ) {
					return null;
				}
				$t = get_term_by( 'slug', sanitize_title( $key ), $tax[ $kind ] );
				if ( ! $t instanceof WP_Term ) {
					return null;
				}
				if ( 'catlink' === $kind || 'brandlink' === $kind ) {
					$u = get_term_link( $t );
					return is_wp_error( $u ) ? null : $rel( $u );
				}
				return (int) $t->term_id;
			case 'sku':
				return function_exists( 'wc_get_product_id_by_sku' ) ? ( (int) wc_get_product_id_by_sku( $key ) ?: null ) : null;
			case 'pageid':
				$p = $page( sanitize_title( $key ) );
				return $p ? (int) $p->ID : null;
			case 'pagelink':
				$p = $page( sanitize_title( $key ) );
				return $p ? $rel( get_permalink( $p ) ) : null;
			case 'listlink':
				return '/' . sanitize_title( $key ) . '/';
		}
		return null;
	};
}

/** Menü öğelerini (iç içe) yazar. */
function pm_package_menu_items( int $menu, array $items, int $parent, callable $resolve, array &$missing, int &$n ): void {
	foreach ( $items as $it ) {
		if ( ! is_array( $it ) || ++$n > 200 ) {
			continue;
		}
		$title = sanitize_text_field( (string) ( $it['title'] ?? '' ) );
		$args  = array( 'menu-item-title' => $title, 'menu-item-status' => 'publish', 'menu-item-parent-id' => $parent );
		if ( ! empty( $it['page'] ) ) {
			$id = $resolve( 'pageid', (string) $it['page'] );
			if ( ! $id ) {
				$missing[] = 'pageid:' . $it['page'];
				continue;
			}
			$args += array( 'menu-item-type' => 'post_type', 'menu-item-object' => 'page', 'menu-item-object-id' => (int) $id );
		} elseif ( ! empty( $it['cat'] ) || ! empty( $it['brand'] ) ) {
			$kind = ! empty( $it['cat'] ) ? 'cat' : 'brand';
			$id   = $resolve( $kind, (string) $it[ $kind ] );
			if ( ! $id ) {
				$missing[] = $kind . ':' . $it[ $kind ];
				continue;
			}
			$args += array( 'menu-item-type' => 'taxonomy', 'menu-item-object' => 'cat' === $kind ? 'product_cat' : 'product_brand', 'menu-item-object-id' => (int) $id );
		} else {
			$url = ! empty( $it['list'] ) ? '/' . sanitize_title( (string) $it['list'] ) . '/' : (string) ( $it['url'] ?? '' );
			if ( '' === $url || ! preg_match( '#^(/|https?://|\#)#', $url ) ) {
				continue;
			}
			$args += array( 'menu-item-type' => 'custom', 'menu-item-url' => 0 === strpos( $url, '/' ) ? home_url( $url ) : esc_url_raw( $url ) );
		}
		if ( '' === $title && 'custom' === $args['menu-item-type'] ) {
			continue;
		}
		$id = wp_update_nav_menu_item( $menu, 0, $args );
		if ( ! is_wp_error( $id ) && ! empty( $it['children'] ) && is_array( $it['children'] ) ) {
			pm_package_menu_items( $menu, $it['children'], (int) $id, $resolve, $missing, $n );
		}
	}
}

/**
 * Paketi doğrular ve (dry değilse) uygular.
 *
 * @return array{ok:bool, dry:bool, errors:string[], warnings:string[], missing:string[], written:array}
 */
function pm_apply_package( array $pkg, bool $dry = false ): array {
	pm_package_load_admin();
	$errors  = array();
	$warn    = array();
	$missing = array();
	$written = array( 'settings' => 0, 'texts' => 0, 'layouts' => array(), 'menus' => array(), 'images' => 0, 'site' => array() );

	// 1) Ayarlar: bilinen yol, gizli değil, seçim/renk geçerli.
	$schema = pm_admin_schema() + pm_panel_extra_schema();
	$fields = pm_admin_fields( $schema );
	$set    = Package::flatten( is_array( $pkg['settings'] ?? null ) ? $pkg['settings'] : array(), static fn( string $p ) => isset( $fields[ $p ] ) );
	foreach ( $set as $path => $v ) {
		$fd = $fields[ $path ]['fd'] ?? null;
		if ( ! $fd ) {
			$errors[] = 'Bilinmeyen ayar: ' . $path;
			continue;
		}
		if ( ! empty( $fd['secret'] ) ) {
			$errors[] = 'Gizli ayar paketle yazılamaz: ' . $path;
			continue;
		}
		if ( 'select' === $fd['type'] && ( ! is_scalar( $v ) || ! in_array( (string) $v, array_map( static fn( $o ) => (string) ( is_array( $o ) ? $o['value'] : $o ), (array) $fd['options'] ), true ) ) ) {
			$errors[] = 'Geçersiz seçim: ' . $path . ' = ' . ( is_scalar( $v ) ? (string) $v : gettype( $v ) );
		} elseif ( 'color' === $fd['type'] && '' !== $v && null === Schema::color( $v ) ) {
			$errors[] = 'Geçersiz renk: ' . $path;
		}
	}
	// 2) Metinler: bilinmeyen anahtar uyarı (atlanır).
	$texts = is_array( $pkg['texts'] ?? null ) ? $pkg['texts'] : array();
	$known = function_exists( 'pm_texts' ) ? pm_texts() : array();
	foreach ( array_keys( $texts ) as $k ) {
		if ( ! isset( $known[ $k ] ) ) {
			$warn[] = 'Bilinmeyen metin anahtarı atlandı: ' . $k;
			unset( $texts[ $k ] );
		}
	}
	// 3) Düzenler: yuva geçerli + doğrulamada hiçbir öğe düşmemeli (bilinmeyen bileşen/varyant = panel/tema sürüm uyuşmazlığı).
	$layouts = array();
	foreach ( is_array( $pkg['layouts'] ?? null ) ? $pkg['layouts'] : array() as $key => $l ) {
		$slot = Package::page_slot( (string) $key );
		if ( ! $slot || ! is_array( $l ) ) {
			$errors[] = 'Geçersiz düzen yuvası: ' . $key;
			continue;
		}
		$drop = Package::dropped( $l, Layout::validate( $l, array( Registry::class, 'has_variant' ) ) );
		if ( $drop ) {
			$errors[] = 'Düzende tanınmayan bileşen (' . $key . '): ' . implode( ', ', $drop );
			continue;
		}
		$layouts[ (string) $key ] = array( $slot, $l );
	}
	// 4) Menüler: konum temada kayıtlı olmalı.
	$locs  = get_registered_nav_menus();
	$menus = array();
	foreach ( is_array( $pkg['menus'] ?? null ) ? $pkg['menus'] : array() as $m ) {
		$loc = is_array( $m ) ? (string) ( $m['location'] ?? '' ) : '';
		if ( ! isset( $locs[ $loc ] ) ) {
			$errors[] = 'Bilinmeyen menü konumu: ' . $loc;
			continue;
		}
		$menus[] = $m;
	}
	if ( $errors || $dry ) {
		return array( 'ok' => ! $errors, 'dry' => $dry, 'errors' => $errors, 'warnings' => $warn, 'missing' => array(), 'written' => $written );
	}

	// 5) Görseller → başvuru çözücüsü.
	$imgs              = pm_package_images( is_array( $pkg['images'] ?? null ) ? $pkg['images'] : array(), $warn );
	$written['images'] = count( $imgs );
	$resolve           = pm_package_resolver( $imgs );
	$fix               = static function ( $v ) use ( $resolve, &$missing ) {
		$v = Package::resolve( $v, $resolve, $missing );
		return function_exists( 'pm_demo_resolve' ) ? pm_demo_resolve( $v ) : $v;
	};

	// 6) Ayarlar + metinler (tek kayıt).
	$saved = pm_admin_saved();
	foreach ( $set as $path => $v ) {
		pm_set_path( $saved, $path, pm_admin_clean( $fields[ $path ]['fd'], $fix( $v ) ) );
		++$written['settings'];
	}
	if ( $texts ) {
		$own = isset( $saved['texts'] ) && is_array( $saved['texts'] ) ? $saved['texts'] : array();
		foreach ( $texts as $k => $v ) {
			if ( ! is_scalar( $v ) ) {
				continue;
			}
			$d = $known[ $k ];
			$v = ! empty( $d['area'] ) ? sanitize_textarea_field( str_replace( "\r\n", "\n", (string) $v ) ) : sanitize_text_field( (string) $v );
			if ( $v === $d['d'] ) {
				unset( $own[ $k ] );
			} else {
				$own[ $k ] = $v;
			}
			++$written['texts'];
		}
		$saved['texts'] = $own;
	}
	if ( $written['settings'] || $written['texts'] ) {
		pm_admin_commit( $saved );
	}

	// 7) Düzenler (sayfa yuvası slug'la; sayfa yoksa atlanır).
	foreach ( $layouts as $key => list( $slot, $l ) ) {
		if ( 'page' === $slot[0] ) {
			$id = $resolve( 'pageid', $slot[1] );
			if ( ! $id ) {
				$warn[] = 'Sayfa yok, düzeni atlandı: ' . $slot[1];
				continue;
			}
			$name = 'page:' . $id;
		} else {
			$name = 'id' === $slot[0] ? 'page:' . $slot[1] : $slot[1];
		}
		$post = Slots::post( $name );
		if ( Slots::save( $name, $fix( $l ), $post ? $post->post_title : 'PivoXML — ' . $key ) ) {
			$written['layouts'][] = (string) $key;
		}
	}

	// 8) Menüler: adla bul ya da aç, öğeleri baştan yaz, konuma bağla (etkin temanın — alt tema dahil — konumları).
	$assign = (array) get_theme_mod( 'nav_menu_locations', array() );
	foreach ( $menus as $m ) {
		$name = sanitize_text_field( (string) ( $m['name'] ?? $locs[ $m['location'] ] ) );
		$obj  = wp_get_nav_menu_object( $name );
		$mid  = $obj ? (int) $obj->term_id : (int) wp_create_nav_menu( $name );
		if ( ! $mid || is_wp_error( $mid ) ) {
			$warn[] = 'Menü oluşturulamadı: ' . $name;
			continue;
		}
		$old_items = wp_get_nav_menu_items( $mid, array( 'post_status' => 'any' ) );
		foreach ( is_array( $old_items ) ? $old_items : array() as $old ) {
			wp_delete_post( (int) $old->ID, true );
		}
		$n = 0;
		pm_package_menu_items( $mid, is_array( $m['items'] ?? null ) ? $m['items'] : array(), 0, $resolve, $missing, $n );
		$assign[ (string) $m['location'] ] = $mid;
		$written['menus'][]                = (string) $m['location'];
	}
	if ( $written['menus'] ) {
		set_theme_mod( 'nav_menu_locations', $assign );
	}

	// 9) Site kimliği.
	$site = is_array( $pkg['site'] ?? null ) ? $pkg['site'] : array();
	if ( isset( $site['name'] ) && '' !== trim( (string) $site['name'] ) ) {
		update_option( 'blogname', sanitize_text_field( (string) $site['name'] ) );
		$written['site'][] = 'name';
	}
	if ( isset( $site['tagline'] ) ) {
		update_option( 'blogdescription', sanitize_text_field( (string) $site['tagline'] ) );
		$written['site'][] = 'tagline';
	}
	if ( ! empty( $site['icon'] ) ) {
		$icon = (int) $fix( $site['icon'] );
		if ( $icon > 0 ) {
			update_option( 'site_icon', $icon );
			$written['site'][] = 'icon';
		}
	}

	foreach ( array( 'settings', 'menus' ) as $g ) {
		Cache::bump( $g );
	}
	do_action( 'litespeed_purge_all' );
	return array( 'ok' => true, 'dry' => false, 'errors' => array(), 'warnings' => $warn, 'missing' => array_values( array_unique( $missing ) ), 'written' => $written );
}
