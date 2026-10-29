<?php
/**
 * Düzen (layout) modeli: doğrulama + 12 sütunlu ızgara sınıfları. Saf PHP.
 * Model: { schema, sections: [ { id, settings, items: [ { id, c, v, p, span, rows, hide } ] } ] }
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Layout {

	const BPS          = array( 'lg', 'md', 'sm' );
	const CONTAINERS   = array( 'boxed', 'wide', 'full' );
	const SPACES       = array( 'none', 'sm', 'md', 'lg' );
	const MAX_SECTIONS = 40;
	const MAX_ITEMS    = 24;

	/**
	 * @param array    $raw         Ham düzen.
	 * @param callable $has_variant fn(string $component, string $variant): bool
	 */
	public static function validate( array $raw, callable $has_variant ): array {
		$out      = array( 'schema' => 1, 'sections' => array() );
		$sections = isset( $raw['sections'] ) && is_array( $raw['sections'] ) ? array_values( $raw['sections'] ) : array();
		foreach ( array_slice( $sections, 0, self::MAX_SECTIONS ) as $si => $s ) {
			if ( ! is_array( $s ) ) {
				continue;
			}
			$sec   = array(
				'id'       => self::id( $s['id'] ?? '', 's' . ( $si + 1 ) ),
				'settings' => self::settings( is_array( $s['settings'] ?? null ) ? $s['settings'] : array() ),
				'items'    => array(),
			);
			$items = is_array( $s['items'] ?? null ) ? array_values( $s['items'] ) : array();
			foreach ( array_slice( $items, 0, self::MAX_ITEMS ) as $ii => $it ) {
				if ( ! is_array( $it ) || ! is_string( $it['c'] ?? null ) ) {
					continue;
				}
				$v = is_string( $it['v'] ?? null ) ? $it['v'] : '';
				if ( ! $has_variant( $it['c'], $v ) ) {
					continue;
				}
				$item = array(
					'id'   => self::id( $it['id'] ?? '', 'i' . ( $ii + 1 ) ),
					'c'    => $it['c'],
					'v'    => $v,
					'p'    => is_array( $it['p'] ?? null ) ? $it['p'] : array(),
					'span' => self::span( is_array( $it['span'] ?? null ) ? $it['span'] : array() ),
				);
				$rows = self::rows( is_array( $it['rows'] ?? null ) ? $it['rows'] : array() );
				if ( $rows ) {
					$item['rows'] = $rows;
				}
				$hide = self::hide( is_array( $it['hide'] ?? null ) ? $it['hide'] : array() );
				if ( $hide ) {
					$item['hide'] = $hide;
				}
				$sec['items'][] = $item;
			}
			$out['sections'][] = $sec;
		}
		return $out;
	}

	private static function id( $v, string $fallback ): string {
		return ( is_string( $v ) && preg_match( '/^[a-z0-9-]{1,32}$/', $v ) ) ? $v : $fallback;
	}

	private static function settings( array $s ): array {
		$pad = is_array( $s['pad'] ?? null ) ? $s['pad'] : array();
		$out = array(
			'container' => in_array( $s['container'] ?? null, self::CONTAINERS, true ) ? $s['container'] : 'boxed',
			'pad'       => array(
				't' => in_array( $pad['t'] ?? null, self::SPACES, true ) ? $pad['t'] : 'md',
				'b' => in_array( $pad['b'] ?? null, self::SPACES, true ) ? $pad['b'] : 'md',
			),
			'gap'       => in_array( $s['gap'] ?? null, self::SPACES, true ) ? $s['gap'] : 'md',
		);
		$bg = Schema::color( $s['bg'] ?? null );
		if ( null !== $bg && '#' !== $bg[0] ) {
			$out['bg'] = $bg; // Yalnız belirteç adı (surface, surface2, primary…) — sınıf olarak basılır.
		}
		$hide = self::hide( is_array( $s['hide'] ?? null ) ? $s['hide'] : array() );
		if ( $hide ) {
			$out['hide'] = $hide;
		}
		return $out;
	}

	private static function span( array $s ): array {
		$out = array();
		foreach ( self::BPS as $bp ) {
			$n          = is_numeric( $s[ $bp ] ?? null ) ? (int) $s[ $bp ] : 12;
			$out[ $bp ] = max( 1, min( 12, $n ) );
		}
		return $out;
	}

	private static function rows( array $r ): array {
		$out = array();
		foreach ( self::BPS as $bp ) {
			if ( is_numeric( $r[ $bp ] ?? null ) && (int) $r[ $bp ] > 1 ) {
				$out[ $bp ] = min( 4, (int) $r[ $bp ] );
			}
		}
		return $out;
	}

	private static function hide( array $h ): array {
		$out = array();
		foreach ( self::BPS as $bp ) {
			if ( ! empty( $h[ $bp ] ) ) {
				$out[ $bp ] = true;
			}
		}
		return $out;
	}

	public static function item_classes( array $it ): string {
		$c = array( 'pm-i' );
		foreach ( self::BPS as $bp ) {
			$c[] = 'pm-span-' . $bp . '-' . (int) ( $it['span'][ $bp ] ?? 12 );
		}
		foreach ( (array) ( $it['rows'] ?? array() ) as $bp => $n ) {
			$c[] = 'pm-rows-' . $bp . '-' . (int) $n;
		}
		foreach ( (array) ( $it['hide'] ?? array() ) as $bp => $on ) {
			if ( $on ) {
				$c[] = 'pm-hide-' . $bp;
			}
		}
		return implode( ' ', $c );
	}

	public static function section_classes( array $s ): string {
		$st = $s['settings'] ?? array();
		$c  = array( 'pm-s', 'pm-s--' . ( $st['container'] ?? 'boxed' ), 'pm-pt-' . ( $st['pad']['t'] ?? 'md' ), 'pm-pb-' . ( $st['pad']['b'] ?? 'md' ), 'pm-gap-' . ( $st['gap'] ?? 'md' ) );
		if ( ! empty( $st['bg'] ) ) {
			$c[] = 'pm-bg-' . $st['bg'];
		}
		foreach ( (array) ( $st['hide'] ?? array() ) as $bp => $on ) {
			if ( $on ) {
				$c[] = 'pm-hide-' . $bp;
			}
		}
		return implode( ' ', $c );
	}

	/** Düzende kullanılan benzersiz bileşen kimlikleri (görülme sırasıyla). */
	public static function components( array $layout ): array {
		$ids = array();
		foreach ( (array) ( $layout['sections'] ?? array() ) as $s ) {
			foreach ( (array) ( $s['items'] ?? array() ) as $it ) {
				if ( isset( $it['c'] ) && ! in_array( $it['c'], $ids, true ) ) {
					$ids[] = $it['c'];
				}
			}
		}
		return $ids;
	}
}
