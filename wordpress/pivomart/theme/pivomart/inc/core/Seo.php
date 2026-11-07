<?php
/**
 * Dahili SEO — saf yardımcılar (metin kırpma, Organization JSON-LD). WordPress kancaları inc/seo.php'de.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Seo {

	/**
	 * Filtre/sıralama adreslerinin tarama kuralları. Marka ve öznitelik kombinasyonları sınırsızdır; botlar bunları
	 * gezerken Lider'de önbellek 10 günde 100 GB'a ulaşıp diski doldurdu (2026-11-07). Ürün ve kategori adresleri açık kalır.
	 */
	const ROBOTS_DISALLOW = array(
		'/*?*pm_brand=',
		'/*?*pm_stock=',
		'/*?*pm_quick=',
		'/*?*filter_',
		'/*?*query_type_',
		'/*?*min_price=',
		'/*?*max_price=',
		'/*?*orderby=',
		'/*?*per_page=',
		'/*?*per_row=',
		'/*?*shop_view=',
	);

	/** robots.txt: kuralları "User-agent: *" grubuna ekler (grup yoksa açar); diğer gruplara ve satırlara dokunmaz. */
	public static function robots_txt( string $txt ): string {
		$rules = implode( "\n", array_map( static fn( string $p ): string => 'Disallow: ' . $p, self::ROBOTS_DISALLOW ) );
		$out   = preg_replace( '/^User-agent:[ \t]*\*[ \t]*\r?$/mi', "\$0\n" . $rules, $txt, 1, $n );
		if ( null !== $out && $n > 0 ) {
			return $out;
		}
		return "User-agent: *\n" . $rules . "\n\n" . $txt;
	}

	/** Meta açıklama: etiketsiz, tek satır, en çok $max karakter (sözcük sınırında, "…" ile). */
	public static function clip( string $html, int $max = 158 ): string {
		$t = html_entity_decode( strip_tags( preg_replace( '#<(script|style)[^>]*>.*?</\1>#is', ' ', $html ) ?? '' ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		$t = trim( (string) preg_replace( '/\s+/u', ' ', $t ) );
		if ( mb_strlen( $t ) <= $max ) {
			return $t;
		}
		$cut = mb_substr( $t, 0, $max - 1 );
		$sp  = mb_strrpos( $cut, ' ' );
		if ( false !== $sp && $sp > $max * 0.6 ) {
			$cut = mb_substr( $cut, 0, $sp );
		}
		return rtrim( $cut, " ,.;:-–—" ) . '…';
	}

	/**
	 * Organization şeması (yalnız dolu alanlar). $f: unvan, telefon, eposta, adres; $site: name, url, logo.
	 */
	public static function organization( array $f, array $site ): array {
		$o = array(
			'@context' => 'https://schema.org',
			'@type'    => 'Organization',
			'name'     => (string) ( $f['unvan'] ?? '' ) ?: (string) ( $site['name'] ?? '' ),
			'url'      => (string) ( $site['url'] ?? '' ),
		);
		if ( ! empty( $site['name'] ) && $site['name'] !== $o['name'] ) {
			$o['alternateName'] = (string) $site['name'];
		}
		if ( ! empty( $site['logo'] ) ) {
			$o['logo'] = (string) $site['logo'];
		}
		if ( ! empty( $f['telefon'] ) ) {
			$o['telephone'] = (string) $f['telefon'];
		}
		if ( ! empty( $f['eposta'] ) ) {
			$o['email'] = (string) $f['eposta'];
		}
		if ( ! empty( $f['adres'] ) ) {
			$o['address'] = array( '@type' => 'PostalAddress', 'streetAddress' => (string) $f['adres'], 'addressCountry' => 'TR' );
		}
		$same = array_values( array_filter( array_map( 'strval', (array) ( $site['same_as'] ?? array() ) ), static fn( $u ) => (bool) preg_match( '#^https://#', $u ) ) );
		if ( $same ) {
			$o['sameAs'] = $same;
		}
		return $o;
	}
}
