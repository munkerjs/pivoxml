<?php
/**
 * İkon sprite'ı (assets/icons.svg) — <use href> ile tek istek, tarayıcı önbellekli.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Icons {

	public static function names(): array {
		static $names = null;
		if ( null === $names ) {
			$svg   = (string) @file_get_contents( PM_DIR . '/assets/icons.svg' );
			$names = preg_match_all( '/<symbol id="([a-z0-9-]+)"/', $svg, $m ) ? $m[1] : array();
		}
		return $names;
	}

	/** Sprite adresi: dosya değişince (yeni ikon) tarayıcı önbelleği de yenilensin. */
	public static function url(): string {
		static $url = null;
		if ( null === $url ) {
			$url = PM_URI . '/assets/icons.svg?v=' . PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/icons.svg' );
		}
		return $url;
	}

	public static function svg( string $name, string $class = 'pm-ic', string $label = '' ): string {
		$name  = preg_replace( '/[^a-z0-9-]/', '', $name );
		$aria  = '' === $label ? ' aria-hidden="true"' : ' role="img" aria-label="' . esc_attr( $label ) . '"';
		$href  = self::url() . '#' . $name;
		return '<svg class="' . esc_attr( $class ) . '"' . $aria . ' focusable="false"><use href="' . esc_url( $href ) . '"/></svg>';
	}
}
