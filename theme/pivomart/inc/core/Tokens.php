<?php
/**
 * Tasarım belirteçleri → :root CSS değişkenleri. Saf PHP.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Tokens {

	const COLORS = array( 'primary', 'secondary', 'text', 'muted', 'surface', 'surface2', 'border', 'success', 'danger', 'warning' );
	const FONTS  = array( 'Inter', 'system' );

	public static function css( array $t, array $defaults ): string {
		$v = array();
		foreach ( self::COLORS as $c ) {
			$hex = Schema::color( $t[ $c ] ?? null );
			if ( null === $hex || '#' !== $hex[0] ) {
				$hex = $defaults[ $c ];
			}
			$v[ 'pm-' . $c ]          = $hex;
			$v[ 'pm-' . $c . '-rgb' ] = self::rgb( $hex );
		}
		$v['pm-radius']    = self::px( $t['radius'] ?? null, $defaults['radius'], 0, 32 );
		$v['pm-radius-lg'] = self::px( $t['radius_lg'] ?? null, $defaults['radius_lg'], 0, 48 );
		$v['pm-container'] = self::px( $t['container'] ?? null, $defaults['container'], 960, 2400 );
		$v['pm-content-w'] = self::px( $t['content'] ?? null, $defaults['content'] ?? 1220, 600, 2400 );
		$font              = in_array( $t['font'] ?? null, self::FONTS, true ) ? $t['font'] : $defaults['font'];
		$stack             = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
		$v['pm-font']      = 'system' === $font ? $stack : '"' . $font . '",' . $stack;
		$out               = array();
		foreach ( $v as $k => $val ) {
			$out[] = '--' . $k . ':' . $val;
		}
		return ':root{' . implode( ';', $out ) . '}';
	}

	public static function rgb( string $hex ): string {
		return hexdec( substr( $hex, 1, 2 ) ) . ' ' . hexdec( substr( $hex, 3, 2 ) ) . ' ' . hexdec( substr( $hex, 5, 2 ) );
	}

	private static function px( $v, $default, int $min, int $max ): string {
		$n = is_numeric( $v ) ? (int) $v : (int) $default;
		return max( $min, min( $max, $n ) ) . 'px';
	}
}
