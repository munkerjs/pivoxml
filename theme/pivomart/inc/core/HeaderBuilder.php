<?php
/**
 * Header oluşturucu — veri modeli ve doğrulama (saf, birim testli).
 *
 * Kayıt (Settings 'hb'): { active: '' | header kimliği, headers: [ { id, name, sticky, desktop: rows, mobile: rows } ] }
 * rows: { top|main|bottom: { on, h, bg, border, l: [öğe], c: [öğe], r: [öğe] } }, öğe: { t: tür, o: { seçenekler } }
 * active '' = klasik header (Header ve duyuru → Header stili) — mevcut siteler değişmez.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class HeaderBuilder {

	const ROWS        = array( 'top', 'main', 'bottom' );
	const COLS        = array( 'l', 'c', 'r' );
	const BG          = array( 'surface', 'surface2', 'dark', 'primary', 'secondary' );
	const MAX_HEADERS = 8;
	const MAX_ITEMS   = 8;

	/** Tür → [cihazlar, seçenek şeması]. Seçenek: 'bool' | 'text' | 'url'. */
	const TYPES = array(
		'logo'     => array( 'dm', array() ),
		'search'   => array( 'd', array( 'cats' => 'bool' ) ),
		'msearch'  => array( 'm', array() ),
		'menu'     => array( 'd', array() ),
		'cats'     => array( 'd', array( 'label' => 'text' ) ),
		'topmenu'  => array( 'd', array() ),
		'phone'    => array( 'dm', array() ),
		'text'     => array( 'dm', array( 'text' => 'text', 'url' => 'url' ) ),
		'account'  => array( 'dm', array( 'label' => 'bool' ) ),
		'wishlist' => array( 'dm', array() ),
		'compare'  => array( 'dm', array() ),
		'cart'     => array( 'dm', array( 'total' => 'bool' ) ),
		'promo'    => array( 'dm', array() ),
		'social'   => array( 'dm', array() ),
		'burger'   => array( 'm', array() ),
		'divider'  => array( 'd', array() ),
	);

	/** Ham kayıt → temiz kayıt. Bilinmeyen tür/alan atılır; etkin header listede yoksa klasiğe döner. */
	public static function validate( array $raw ): array {
		$out  = array( 'active' => '', 'headers' => array() );
		$seen = array();
		foreach ( array_slice( is_array( $raw['headers'] ?? null ) ? array_values( $raw['headers'] ) : array(), 0, self::MAX_HEADERS ) as $i => $h ) {
			if ( ! is_array( $h ) ) {
				continue;
			}
			$id = self::id( $h['id'] ?? '', 'h' . ( $i + 1 ) );
			while ( isset( $seen[ $id ] ) ) {
				$id .= 'x';
			}
			$seen[ $id ]      = true;
			$out['headers'][] = array(
				'id'      => $id,
				'name'    => self::text( $h['name'] ?? '', 60 ) ?: 'Header ' . ( $i + 1 ),
				'sticky'  => ! empty( $h['sticky'] ),
				'desktop' => self::rows( is_array( $h['desktop'] ?? null ) ? $h['desktop'] : array(), 'd' ),
				'mobile'  => self::rows( is_array( $h['mobile'] ?? null ) ? $h['mobile'] : array(), 'm' ),
			);
		}
		$active        = is_string( $raw['active'] ?? null ) ? $raw['active'] : '';
		$out['active'] = isset( $seen[ $active ] ) ? $active : '';
		return $out;
	}

	public static function rows( array $raw, string $device ): array {
		$out = array();
		foreach ( self::ROWS as $r ) {
			$row       = is_array( $raw[ $r ] ?? null ) ? $raw[ $r ] : array();
			$out[ $r ] = array(
				'on'     => array_key_exists( 'on', $row ) ? ! empty( $row['on'] ) : 'main' === $r,
				'h'      => max( 30, min( 160, (int) ( $row['h'] ?? ( 'main' === $r ? ( 'd' === $device ? 84 : 56 ) : ( 'd' === $device ? 44 : 52 ) ) ) ) ),
				'bg'     => in_array( $row['bg'] ?? '', self::BG, true ) ? $row['bg'] : 'surface',
				'border' => ! empty( $row['border'] ),
			);
			foreach ( self::COLS as $c ) {
				$items = array();
				foreach ( array_slice( is_array( $row[ $c ] ?? null ) ? array_values( $row[ $c ] ) : array(), 0, self::MAX_ITEMS ) as $e ) {
					$e = is_array( $e ) ? self::element( $e, $device ) : null;
					if ( $e ) {
						$items[] = $e;
					}
				}
				$out[ $r ][ $c ] = $items;
			}
		}
		return $out;
	}

	public static function element( array $e, string $device ): ?array {
		$t = is_string( $e['t'] ?? null ) ? $e['t'] : '';
		if ( ! isset( self::TYPES[ $t ] ) || false === strpos( self::TYPES[ $t ][0], $device ) ) {
			return null;
		}
		$o  = array();
		$in = is_array( $e['o'] ?? null ) ? $e['o'] : array();
		foreach ( self::TYPES[ $t ][1] as $k => $kind ) {
			if ( 'bool' === $kind ) {
				$o[ $k ] = ! empty( $in[ $k ] );
			} elseif ( 'url' === $kind ) {
				$o[ $k ] = Schema::url( $in[ $k ] ?? '' );
			} else {
				$o[ $k ] = self::text( $in[ $k ] ?? '', 200 );
			}
		}
		return array( 't' => $t, 'o' => $o );
	}

	/** Hazır başlangıç düzenleri. */
	public static function preset( string $name ): array {
		$e = static fn( string $t, array $o = array() ) => array( 't' => $t, 'o' => $o );
		$d = array(
			'top'    => array( 'on' => true, 'h' => 38, 'bg' => 'surface', 'border' => true, 'l' => array( $e( 'topmenu' ) ), 'c' => array(), 'r' => array( $e( 'phone' ) ) ),
			'main'   => array( 'on' => true, 'h' => 84, 'bg' => 'surface', 'border' => false, 'l' => array( $e( 'logo' ) ), 'c' => array( $e( 'search', array( 'cats' => false ) ) ), 'r' => array( $e( 'promo' ), $e( 'account', array( 'label' => true ) ), $e( 'wishlist' ), $e( 'compare' ), $e( 'cart', array( 'total' => true ) ) ) ),
			'bottom' => array( 'on' => true, 'h' => 52, 'bg' => 'surface', 'border' => true, 'l' => array( $e( 'cats', array( 'label' => '' ) ), $e( 'menu' ) ), 'c' => array(), 'r' => array() ),
		);
		$m = array(
			'top'    => array( 'on' => false ),
			'main'   => array( 'on' => true, 'h' => 56, 'bg' => 'surface', 'border' => false, 'l' => array( $e( 'burger' ) ), 'c' => array( $e( 'logo' ) ), 'r' => array( $e( 'promo' ), $e( 'cart' ) ) ),
			'bottom' => array( 'on' => true, 'h' => 56, 'bg' => 'surface', 'border' => true, 'l' => array(), 'c' => array( $e( 'msearch' ) ), 'r' => array() ),
		);
		if ( 'centered' === $name ) {
			$d['main']['l']   = array( $e( 'search', array( 'cats' => false ) ) );
			$d['main']['c']   = array( $e( 'logo' ) );
			$d['bottom']['l'] = array();
			$d['bottom']['c'] = array( $e( 'cats', array( 'label' => '' ) ), $e( 'menu' ) );
		} elseif ( 'compact' === $name ) {
			$d['top']['on']    = false;
			$d['bottom']['on'] = false;
			$d['main']['h']    = 72;
			$d['main']['l']    = array( $e( 'logo' ), $e( 'cats', array( 'label' => '' ) ) );
			$d['main']['c']    = array( $e( 'search', array( 'cats' => false ) ) );
			$d['main']['r']    = array( $e( 'account', array( 'label' => false ) ), $e( 'wishlist' ), $e( 'cart', array( 'total' => false ) ) );
			$m['bottom']['on'] = false;
			$m['main']['r']    = array( $e( 'account' ), $e( 'cart' ) );
		}
		return array(
			'desktop' => self::rows( $d, 'd' ),
			'mobile'  => self::rows( $m, 'm' ),
		);
	}

	private static function id( $v, string $fallback ): string {
		$v = is_string( $v ) ? strtolower( (string) preg_replace( '/[^a-z0-9_-]/i', '', $v ) ) : '';
		return '' !== $v ? substr( $v, 0, 24 ) : $fallback;
	}

	private static function text( $v, int $max ): string {
		if ( ! is_scalar( $v ) ) {
			return '';
		}
		$v = trim( (string) preg_replace( '/[\x00-\x1F\x7F]/u', ' ', strip_tags( (string) $v ) ) );
		return function_exists( 'mb_substr' ) ? mb_substr( $v, 0, $max ) : substr( $v, 0, $max );
	}
}
