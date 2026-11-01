<?php
/**
 * İletişim haritası adresi (saf, birim testli): mağaza adresi / özel arama metni / koordinat / Google Haritalar
 * bağlantısı → Google Haritalar yerleştirme (iframe) adresi ve "haritada aç" bağlantısı. API anahtarı gerekmez.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Maps {

	/** "41.0459, 28.9592" → [41.0459, 28.9592] (geçersizse null). */
	public static function coords( string $s ): ?array {
		if ( ! preg_match( '/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/', $s, $m ) ) {
			return null;
		}
		$lat = (float) $m[1];
		$lng = (float) $m[2];
		return ( abs( $lat ) <= 90 && abs( $lng ) <= 180 ) ? array( $lat, $lng ) : null;
	}

	/**
	 * Google Haritalar bağlantısı: yerleştirme adresi (…/maps/embed?pb=…) olduğu gibi; adres çubuğundaki
	 * …/@41.06,28.97,17z bağlantısından koordinat. Diğerleri (kısa bağlantı maps.app.goo.gl vb.) null.
	 *
	 * @return array{embed?:string, coords?:array}|null
	 */
	public static function link( string $url ): ?array {
		$url = trim( $url );
		$p   = parse_url( $url );
		if ( ! $p || ! in_array( strtolower( $p['scheme'] ?? '' ), array( 'http', 'https' ), true ) ) {
			return null;
		}
		$host = strtolower( $p['host'] ?? '' );
		if ( ! preg_match( '/(^|\.)google\.[a-z.]{2,6}$/', $host ) ) {
			return null;
		}
		$path = $p['path'] ?? '';
		if ( 0 === strpos( $path, '/maps/embed' ) ) {
			return array( 'embed' => 'https://www.google.com' . $path . ( isset( $p['query'] ) ? '?' . $p['query'] : '' ) );
		}
		// İşletme kaydı bağlantısı: …/data=…!3d41.06…!4d28.97… (kesin nokta) ya da harita görünümü …/@41.06,28.97,17z.
		if ( preg_match( '/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/', $path . '?' . ( $p['query'] ?? '' ), $m ) || preg_match( '/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/', $path, $m ) ) {
			$c = self::coords( $m[1] . ',' . $m[2] );
			return $c ? array( 'coords' => $c ) : null;
		}
		return null;
	}

	/**
	 * @param string $mode   address | query | coords | link
	 * @return array{src:string, open:string}|null src: iframe adresi, open: yeni sekmede haritada aç bağlantısı.
	 */
	public static function build( string $mode, string $address, string $query, string $coords, string $link, int $zoom ): ?array {
		$zoom = max( 3, min( 21, $zoom ) );
		$q    = '';
		if ( 'link' === $mode ) {
			$l = self::link( $link );
			if ( isset( $l['embed'] ) ) {
				return array( 'src' => $l['embed'], 'open' => 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode( trim( $address ) ) );
			}
			$q = isset( $l['coords'] ) ? $l['coords'][0] . ',' . $l['coords'][1] : '';
		} elseif ( 'coords' === $mode ) {
			$c = self::coords( $coords );
			$q = $c ? $c[0] . ',' . $c[1] : '';
		} elseif ( 'query' === $mode ) {
			$q = trim( $query );
		}
		if ( '' === $q ) {
			$q = trim( $address ); // Yöntem boş/geçersizse mağaza adresine düşer.
		}
		if ( '' === $q ) {
			return null;
		}
		return array(
			'src'  => 'https://maps.google.com/maps?q=' . rawurlencode( $q ) . '&z=' . $zoom . '&hl=tr&output=embed',
			'open' => 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode( $q ),
		);
	}
}
