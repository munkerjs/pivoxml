<?php
/**
 * İçerik sürümleri + parça (fragment) önbelleği.
 * Parça önbelleği yalnız kalıcı nesne önbelleği (Redis vb.) varken ve misafir ziyaretçide kullanılır;
 * girişli kullanıcıda her şey canlı render edilir (rol bazlı fiyat/kişisel veri sızmasın).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Cache {

	const GROUPS = array( 'products', 'terms', 'menus', 'settings' );
	const OPTION = 'pm_ver';

	/** @var array<string,int>|null */
	private static $versions = null;

	public static function version( string $group ): int {
		if ( null === self::$versions ) {
			$v              = function_exists( 'get_option' ) ? get_option( self::OPTION, array() ) : array();
			self::$versions = is_array( $v ) ? $v : array();
		}
		return (int) ( self::$versions[ $group ] ?? 1 );
	}

	/** Bir grubun sürümünü artırır → o gruba bağlı tüm parçalar geçersizleşir. */
	public static function bump( string $group ): void {
		static $done = array();
		// Toplu senkronda (PivoXML yüzlerce ürünü tek istekte günceller) istek başına bir kez yaz.
		if ( ! in_array( $group, self::GROUPS, true ) || isset( $done[ $group ] ) ) {
			return;
		}
		$done[ $group ] = true;
		self::version( $group );
		$next                    = max( time(), ( self::$versions[ $group ] ?? 1 ) + 1 );
		self::$versions[ $group ] = $next;
		update_option( self::OPTION, self::$versions, true );
		do_action( 'pm_cache_bumped', $group );
	}

	public static function vary_key( array $groups ): string {
		$parts = array();
		foreach ( $groups as $g ) {
			$parts[] = $g . self::version( $g );
		}
		return implode( '.', $parts );
	}

	public static function enabled(): bool {
		return function_exists( 'wp_using_ext_object_cache' ) && wp_using_ext_object_cache() && ! is_user_logged_in()
			&& ! ( defined( 'PM_NO_FRAGMENT_CACHE' ) && PM_NO_FRAGMENT_CACHE );
	}

	/**
	 * @param callable $fn Üretici; string döner.
	 */
	public static function fragment( string $key, int $ttl, callable $fn ): string {
		if ( $ttl <= 0 || ! self::enabled() ) {
			return (string) $fn();
		}
		$hit = wp_cache_get( $key, 'pivomart' );
		if ( is_string( $hit ) ) {
			return $hit;
		}
		$html = (string) $fn();
		wp_cache_set( $key, $html, 'pivomart', $ttl );
		return $html;
	}

	/** Herhangi bir veri (dizi vb.) için aynı mantık — kalıcı nesne önbelleği yoksa istek içi bellek. */
	public static function remember( string $key, int $ttl, callable $fn ) {
		static $mem = array();
		if ( array_key_exists( $key, $mem ) ) {
			return $mem[ $key ];
		}
		if ( function_exists( 'wp_cache_get' ) ) {
			$found = false;
			$hit   = wp_cache_get( $key, 'pivomart', false, $found );
			if ( $found ) {
				return $mem[ $key ] = $hit;
			}
		}
		$val = $fn();
		if ( function_exists( 'wp_cache_set' ) && $ttl > 0 ) {
			wp_cache_set( $key, $val, 'pivomart', $ttl );
		}
		return $mem[ $key ] = $val;
	}

	public static function hooks(): void {
		$products = static function () {
			self::bump( 'products' );
		};
		foreach ( array( 'woocommerce_update_product', 'woocommerce_new_product', 'woocommerce_delete_product', 'woocommerce_trash_product', 'woocommerce_product_set_stock', 'woocommerce_product_set_stock_status', 'woocommerce_variation_set_stock', 'woocommerce_variation_set_stock_status' ) as $h ) {
			add_action( $h, $products );
		}
		$terms = static function () {
			self::bump( 'terms' );
		};
		foreach ( array( 'created_term', 'edited_term', 'delete_term' ) as $h ) {
			add_action( $h, $terms );
		}
		add_action( 'wp_update_nav_menu', static function () {
			self::bump( 'menus' );
		} );
	}
}
