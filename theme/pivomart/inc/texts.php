<?php
/**
 * Panelden değiştirilebilen sitede görünen metinler (Pivomart → Metinler).
 *
 * Kayıt: inc/texts/*.php — her dosya bir dizi döner:
 *   'anahtar' => array( 'g' => 'Grup', 'l' => 'Yöneticiye açıklama', 'd' => 'Varsayılan metin {degisken}', 'js' => true? , 'area' => true? )
 * Anahtar: küçük harf, rakam, alt çizgi (nokta YOK; ayar yolunda ayırıcıdır).
 * Kullanım: pm_txt( 'cart_free_left', array( 'kalan' => '853₺' ) ) — çıktıda çağıran kaçış yapar (esc_html/esc_attr).
 * Yönetici metni boş bırakırsa '' döner (gizle); çağıran boşsa öğeyi basmamalı.
 * Kalan {yer_tutucu}'lar mağaza bilgilerinden (Facts) doldurulur: {ucretsiz_kargo_esigi}, {iade_suresi}…
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** @return array<string, array{g:string,l:string,d:string,js?:bool,area?:bool}> */
function pm_texts(): array {
	static $all = null;
	if ( null === $all ) {
		$all = array();
		foreach ( glob( PM_DIR . '/inc/texts/*.php' ) ?: array() as $f ) {
			$part = include $f;
			if ( is_array( $part ) ) {
				$all += $part;
			}
		}
		$all = (array) apply_filters( 'pm_texts', $all );
	}
	return $all;
}

/** Yöneticinin kaydettiği metin ya da varsayılan; {değişken}ler doldurulmuş, kaçışsız. */
function pm_txt( string $key, array $vars = array() ): string {
	$reg = pm_texts();
	$own = Settings::get( 'texts.' . $key );
	$v   = is_string( $own ) ? $own : (string) ( $reg[ $key ]['d'] ?? $key );
	if ( '' === $v ) {
		return '';
	}
	foreach ( $vars as $k => $val ) {
		$v = str_replace( '{' . $k . '}', (string) $val, $v );
	}
	if ( false !== strpos( $v, '{' ) ) {
		$filled = Facts::text( $v );
		$v      = null !== $filled ? $filled : (string) preg_replace( '/\{[a-z_]+\}/', '', $v );
	}
	return $v;
}

// Betikteki metinler: PMCFG.t (yalnız 'js' => true olanlar; {değişken}ler istemcide PM.t ile doldurulur).
add_filter(
	'pm_js_config',
	static function ( array $c ) {
		$t = array();
		foreach ( pm_texts() as $k => $def ) {
			if ( ! empty( $def['js'] ) ) {
				$own     = Settings::get( 'texts.' . $k );
				$t[ $k ] = is_string( $own ) ? $own : (string) $def['d'];
			}
		}
		$c['t'] = $t;
		return $c;
	}
);
