<?php
/**
 * Mağaza Kurucu paketi doğrulaması (SAF; birim testli). PivoXML paneli `POST /pivoaffiliate/apply` ile şu biçimi gönderir:
 *
 *   {
 *     settings: { "home.layout": "grid", "tokens.primary": "#2c428b", "texts.pa_buy": "…", … },
 *     menus:    { primary: [ {type:"cat", slug}, {type:"page", slug}, {type:"blog"}, {type:"custom", title, url} ], footer: [ … ] },
 *     front:    { home: {slug, title}, blog: {slug, title} }      // isteğe bağlı: statik ana sayfa + blog sayfası
 *   }
 *
 * Önce tamamı doğrulanır; hata varsa hiçbir şey yazılmaz (inc/package.php).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

const PA_MENU_LOCATIONS = array( 'primary', 'footer' );
const PA_MENU_MAX       = 16;

/**
 * @return array{ok:bool, errors:string[], settings:array, menus:array, front:array}
 */
function pa_package_normalize( $pkg, array $text_keys ): array {
	$errors = array();
	$out    = array( 'settings' => array(), 'menus' => array(), 'front' => array() );
	if ( ! is_array( $pkg ) ) {
		return array( 'ok' => false, 'errors' => array( 'Paket bir nesne olmalı.' ) ) + $out;
	}
	$unknown = array_diff( array_keys( $pkg ), array( 'settings', 'menus', 'front', 'version' ) );
	if ( $unknown ) {
		$errors[] = 'Bilinmeyen paket alanı: ' . implode( ', ', $unknown );
	}

	// Ayarlar: aynı temizleyiciden geçer; geçersiz/bilinmeyen yol paketi reddeder.
	$values = $pkg['settings'] ?? array();
	if ( ! is_array( $values ) ) {
		$errors[] = 'settings bir nesne olmalı.';
		$values   = array();
	}
	list( , $saved, $invalid, $unk ) = pa_settings_apply( pa_settings_defaults(), $values, $text_keys );
	if ( $invalid ) {
		$errors[] = 'Geçersiz ayar: ' . implode( ', ', $invalid );
	}
	if ( $unk ) {
		$errors[] = 'Bilinmeyen ayar: ' . implode( ', ', $unk );
	}
	$out['settings'] = array_intersect_key( $values, array_flip( $saved ) );

	// Menüler.
	$menus = $pkg['menus'] ?? array();
	if ( ! is_array( $menus ) ) {
		$errors[] = 'menus bir nesne olmalı.';
		$menus    = array();
	}
	foreach ( $menus as $loc => $items ) {
		if ( ! in_array( $loc, PA_MENU_LOCATIONS, true ) ) {
			$errors[] = 'Bilinmeyen menü konumu: ' . $loc;
			continue;
		}
		if ( ! is_array( $items ) ) {
			$errors[] = "menus.$loc bir liste olmalı.";
			continue;
		}
		$clean = array();
		foreach ( array_slice( array_values( $items ), 0, PA_MENU_MAX ) as $i => $it ) {
			$type  = is_array( $it ) ? (string) ( $it['type'] ?? '' ) : '';
			$title = is_array( $it ) ? pa_plain( $it['title'] ?? '', 80 ) : '';
			$slug  = is_array( $it ) ? strtolower( pa_plain( $it['slug'] ?? '', 200 ) ) : '';
			if ( in_array( $type, array( 'cat', 'page' ), true ) ) {
				if ( '' === $slug || ! preg_match( '/^[a-z0-9%_\-\/]+$/', $slug ) ) {
					$errors[] = "menus.$loc[$i]: slug gerekli.";
					continue;
				}
				$clean[] = array( 'type' => $type, 'slug' => $slug, 'title' => $title );
			} elseif ( 'custom' === $type ) {
				$url = is_array( $it ) ? pa_https( $it['url'] ?? '' ) : '';
				if ( '' === $title || '' === $url ) {
					$errors[] = "menus.$loc[$i]: başlık ve https adres gerekli.";
					continue;
				}
				$clean[] = array( 'type' => 'custom', 'title' => $title, 'url' => $url );
			} elseif ( in_array( $type, array( 'blog', 'home', 'shop' ), true ) ) {
				$clean[] = array( 'type' => $type, 'title' => $title );
			} else {
				$errors[] = "menus.$loc[$i]: bilinmeyen tür.";
			}
		}
		$out['menus'][ $loc ] = $clean;
	}

	// Ön sayfa / blog sayfası.
	$front = $pkg['front'] ?? array();
	if ( ! is_array( $front ) ) {
		$errors[] = 'front bir nesne olmalı.';
		$front    = array();
	}
	foreach ( array( 'home', 'blog' ) as $k ) {
		if ( ! isset( $front[ $k ] ) ) {
			continue;
		}
		$slug  = is_array( $front[ $k ] ) ? pa_slug( (string) ( $front[ $k ]['slug'] ?? '' ) ) : '';
		$title = is_array( $front[ $k ] ) ? pa_plain( $front[ $k ]['title'] ?? '', 80 ) : '';
		if ( '' === $slug || '' === $title ) {
			$errors[] = "front.$k: slug ve başlık gerekli.";
			continue;
		}
		$out['front'][ $k ] = array( 'slug' => $slug, 'title' => $title );
	}

	return array( 'ok' => ! $errors, 'errors' => $errors ) + $out;
}
