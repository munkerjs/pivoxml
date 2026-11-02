<?php
/**
 * Tema ayarları: defaults.php + pm_settings seçeneği (noktalı yol ile okuma).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Settings {

	const OPTION = 'pm_settings';

	/** @var array|null */
	private static $all = null;

	public static function defaults(): array {
		static $d = null;
		if ( null === $d ) {
			$d = require __DIR__ . '/defaults.php';
			// Alt tema kendi ayar varsayılanlarını ekler (ör. PivoAffiliate "pa.*"); panel ve Settings::get aynı değeri görür.
			$d = function_exists( 'apply_filters' ) ? (array) apply_filters( 'pm_default_settings', $d ) : $d;
		}
		return $d;
	}

	public static function set( ?array $all ): void {
		self::$all = $all;
	}

	public static function all(): array {
		if ( null === self::$all ) {
			$saved     = function_exists( 'get_option' ) ? get_option( self::OPTION, array() ) : array();
			self::$all = self::merge( self::defaults(), is_array( $saved ) ? $saved : array() );
		}
		return self::$all;
	}

	/** Liste değerleri (sıralı diziler) birleştirilmez, değiştirilir. */
	public static function merge( array $base, array $over ): array {
		foreach ( $over as $k => $v ) {
			if ( is_array( $v ) && isset( $base[ $k ] ) && is_array( $base[ $k ] ) && array_values( $v ) !== $v && array_values( $base[ $k ] ) !== $base[ $k ] ) {
				$base[ $k ] = self::merge( $base[ $k ], $v );
			} else {
				$base[ $k ] = $v;
			}
		}
		return $base;
	}

	public static function get( string $path, $default = null ) {
		$cur = self::all();
		foreach ( explode( '.', $path ) as $p ) {
			if ( ! is_array( $cur ) || ! array_key_exists( $p, $cur ) ) {
				return $default;
			}
			$cur = $cur[ $p ];
		}
		return $cur;
	}

	/** Yalnız ayar ekranı/CLI kullanır; çağıran yetki + nonce kontrolünü yapmış olmalı. */
	public static function save( array $values ): void {
		update_option( self::OPTION, $values, true );
		self::$all = null;
		if ( function_exists( 'do_action' ) ) {
			do_action( 'pm_settings_saved', $values );
		}
	}
}
