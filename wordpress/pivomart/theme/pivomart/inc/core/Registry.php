<?php
/**
 * Bileşen kaydı: components/<id>/component.json manifestlerini okur ve doğrular.
 * Geçersiz manifest siteyi çökertmez; bileşen devre dışı kalır ve hata listesine düşer.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Registry {

	const CATEGORIES = array( 'layout', 'header', 'footer', 'shop', 'product', 'content', 'system' ); // system: düzene konmaz (yalnız varlık taşır).

	/** @var array<string,array>|null */
	private static $components = null;

	/** @var string[] */
	private static $errors = array();

	public static function validate_manifest( array $m ): ?array {
		if ( ! is_string( $m['id'] ?? null ) || ! preg_match( '/^[a-z0-9-]{1,40}$/', $m['id'] ) ) {
			return null;
		}
		if ( ! is_string( $m['title'] ?? null ) || ! in_array( $m['category'] ?? null, self::CATEGORIES, true ) ) {
			return null;
		}
		$variants = array();
		foreach ( (array) ( $m['variants'] ?? array() ) as $v ) {
			if ( is_array( $v ) && is_string( $v['id'] ?? null ) && preg_match( '/^[a-z0-9-]{1,40}$/', $v['id'] ) ) {
				$variants[] = array( 'id' => $v['id'], 'title' => (string) ( $v['title'] ?? $v['id'] ) );
			}
		}
		if ( ! $variants || ! is_array( $m['fields'] ?? null ) ) {
			return null;
		}
		foreach ( $m['fields'] as $f ) {
			if ( ! is_array( $f ) || ! is_string( $f['key'] ?? null ) || ! Schema::is_type( (string) ( $f['type'] ?? '' ) ) ) {
				return null;
			}
		}
		$cache = is_array( $m['cache'] ?? null ) ? $m['cache'] : array();
		$vary  = array_values( array_intersect( (array) ( $cache['vary'] ?? array() ), Cache::GROUPS ) );
		return array(
			'id'          => $m['id'],
			'title'       => $m['title'],
			'category'    => $m['category'],
			'description' => (string) ( $m['description'] ?? '' ),
			'variants'    => $variants,
			'variant_ids' => array_column( $variants, 'id' ),
			'fields'      => $m['fields'],
			'cache'       => array( 'ttl' => max( 0, (int) ( $cache['ttl'] ?? 0 ) ), 'vary' => $vary ),
			'assets'      => array(
				'css' => ! empty( $m['assets']['css'] ),
				'js'  => ! empty( $m['assets']['js'] ),
			),
		);
	}

	/** @return array{components: array<string,array>, errors: string[]} */
	public static function scan( string $dir ): array {
		$out = array( 'components' => array(), 'errors' => array() );
		foreach ( glob( rtrim( $dir, '/' ) . '/*/component.json' ) ?: array() as $file ) {
			$raw = json_decode( (string) file_get_contents( $file ), true );
			$m   = is_array( $raw ) ? self::validate_manifest( $raw ) : null;
			$dir_id = basename( dirname( $file ) );
			if ( null === $m || $m['id'] !== $dir_id ) {
				$out['errors'][] = $dir_id . ': geçersiz component.json';
				continue;
			}
			$m['dir']                       = dirname( $file );
			$out['components'][ $m['id'] ] = $m;
		}
		ksort( $out['components'] );
		return $out;
	}

	/** Testler ve önbellek için. */
	public static function set( ?array $components ): void {
		self::$components = $components;
	}

	/** @return array<string,array> */
	public static function all(): array {
		if ( null !== self::$components ) {
			return self::$components;
		}
		$key  = 'registry-' . PM_VERSION . ( defined( 'WP_DEBUG' ) && WP_DEBUG ? '-' . self::mtime() : '' );
		$data = function_exists( 'wp_cache_get' ) ? wp_cache_get( $key, 'pivomart' ) : false;
		if ( ! is_array( $data ) ) {
			$data = self::scan( PM_DIR . '/components' );
			if ( function_exists( 'wp_cache_set' ) ) {
				wp_cache_set( $key, $data, 'pivomart', DAY_IN_SECONDS );
			}
		}
		self::$errors     = $data['errors'];
		self::$components = $data['components'];
		return self::$components;
	}

	/** Geliştirmede manifest değişince önbellek kendiliğinden yenilensin. */
	private static function mtime(): int {
		$t = 0;
		foreach ( glob( PM_DIR . '/components/*/component.json' ) ?: array() as $f ) {
			$t = max( $t, (int) filemtime( $f ) );
		}
		return $t;
	}

	public static function errors(): array {
		self::all();
		return self::$errors;
	}

	public static function get( string $id ): ?array {
		return self::all()[ $id ] ?? null;
	}

	public static function has_variant( string $id, string $variant ): bool {
		$c = self::all()[ $id ] ?? null;
		return null !== $c && in_array( $variant, $c['variant_ids'], true );
	}

	/** Seçim listeleri ("@card_variants" vb.). */
	public static function lists(): array {
		$card = self::get( 'product-card' );
		return array(
			'card_variants' => $card ? $card['variant_ids'] : array(),
		);
	}
}
