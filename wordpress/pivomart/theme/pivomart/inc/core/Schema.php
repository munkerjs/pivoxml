<?php
/**
 * Alan şeması: bileşen props'larının ve ayarların tek temizleme merkezi.
 * Saf PHP — WordPress bağımlılıkları $ctx geri çağırımlarıyla verilir (wp_ctx()).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Schema {

	const TYPES = array( 'text', 'textarea', 'richtext', 'number', 'toggle', 'select', 'color', 'image', 'link', 'icon', 'menu', 'term', 'product', 'products', 'product_source', 'repeater', 'order', 'checks' );

	const SOURCE_TYPES = array( 'latest', 'best_selling', 'most_viewed', 'low_stock', 'on_sale', 'featured', 'category', 'brand', 'tag', 'ids', 'upsells', 'cross_sells', 'related' );

	const SOURCE_ORDERBY = array( 'default', 'date', 'price', 'price-desc', 'popularity', 'rating', 'rand' );

	public static function is_type( string $type ): bool {
		return in_array( $type, self::TYPES, true );
	}

	/**
	 * @param array $fields Alan tanımları (component.json "fields").
	 * @param array $input  Ham girdi.
	 * @param array $ctx    kses, attachment_exists, menu_exists, term_exists, product_exists, icons, lists.
	 */
	public static function sanitize( array $fields, array $input, array $ctx = array() ): array {
		$out = array();
		foreach ( $fields as $f ) {
			if ( ! isset( $f['key'], $f['type'] ) || ! self::is_type( (string) $f['type'] ) ) {
				continue;
			}
			$key       = (string) $f['key'];
			$default   = $f['default'] ?? self::empty_for( $f['type'] );
			$out[ $key ] = array_key_exists( $key, $input ) ? self::value( $f, $input[ $key ], $default, $ctx ) : self::value( $f, $default, $default, $ctx, true );
		}
		return $out;
	}

	private static function empty_for( string $type ) {
		switch ( $type ) {
			case 'number':
			case 'image':
			case 'menu':
			case 'term':
			case 'product':
				return 0;
			case 'toggle':
				return false;
			case 'link':
				return array( 'url' => '', 'label' => '', 'new_tab' => false );
			case 'product_source':
				return array( 'type' => 'latest', 'limit' => 8 );
			case 'repeater':
			case 'order':
			case 'checks':
			case 'products':
				return array();
			default:
				return '';
		}
	}

	/** Varsayılan değer de aynı temizlemeden geçer ($is_default: varsayılanın var olma kontrolü atlanır). */
	private static function value( array $f, $v, $default, array $ctx, bool $is_default = false ) {
		switch ( $f['type'] ) {
			case 'text':
				return is_scalar( $v ) ? self::text( (string) $v ) : self::text( (string) ( is_scalar( $default ) ? $default : '' ) );
			case 'textarea':
				return is_scalar( $v ) ? trim( self::strip_ctrl( strip_tags( (string) $v ), true ) ) : (string) $default;
			case 'code':
				// Özel CSS/JS: yalnız tam HTML yetkisi olan (unfiltered_html) kişi ham kaydeder; diğerlerinde etiketler atılır.
				if ( ! is_scalar( $v ) ) {
					return (string) $default;
				}
				$raw = (string) preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', substr( (string) $v, 0, 100000 ) );
				$ok  = $ctx['unfiltered'] ?? null;
				return trim( is_callable( $ok ) && $ok() ? $raw : strip_tags( $raw ) );
			case 'richtext':
				if ( ! is_scalar( $v ) ) {
					return (string) $default;
				}
				$k = $ctx['kses'] ?? null;
				return trim( is_callable( $k ) ? (string) $k( (string) $v ) : strip_tags( (string) $v ) );
			case 'number':
				if ( ! is_numeric( $v ) ) {
					return $default;
				}
				$n = 0 + $v;
				$n = is_float( $n ) && floor( $n ) == $n ? (int) $n : $n;
				if ( isset( $f['min'] ) ) {
					$n = max( $f['min'], $n );
				}
				if ( isset( $f['max'] ) ) {
					$n = min( $f['max'], $n );
				}
				return $n;
			case 'toggle':
				return self::bool( $v );
			case 'select':
				$opts = self::options( $f, $ctx );
				return ( is_scalar( $v ) && in_array( (string) $v, $opts, true ) ) ? (string) $v : (string) $default;
			case 'color':
				$c = self::color( $v );
				return null === $c ? (string) $default : $c;
			case 'image':
				$id = (int) ( is_numeric( $v ) ? $v : 0 );
				if ( $id <= 0 ) {
					return 0;
				}
				$ok = $ctx['attachment_exists'] ?? null;
				return ( $is_default || ! is_callable( $ok ) || $ok( $id ) ) ? $id : 0;
			case 'menu':
				return self::id_check( $v, $ctx['menu_exists'] ?? null, $is_default );
			case 'term':
				$tax = (string) ( $f['taxonomy'] ?? 'product_cat' );
				$cb  = $ctx['term_exists'] ?? null;
				return self::id_check( $v, is_callable( $cb ) ? fn( $id ) => $cb( $id, $tax ) : null, $is_default );
			case 'product':
				// Tek ürün kimliği (ör. kategori vitrininde "görsel için ürün"). Var olmayan/ürün olmayan kimlik → 0.
				return self::id_check( $v, $ctx['product_exists'] ?? null, $is_default );
			case 'products':
				// Elle seçilen ürün listesi (ör. sepet önerilerinde öne çıkanlar): sıralı, tekrarsız kimlikler; olmayan ürün atılır.
				if ( is_string( $v ) ) {
					$j = json_decode( $v, true );
					$v = is_array( $j ) ? $j : explode( ',', $v );
				}
				$cb  = $ctx['product_exists'] ?? null;
				$max = isset( $f['max'] ) ? max( 1, (int) $f['max'] ) : 24;
				$out = array();
				foreach ( is_array( $v ) ? array_values( $v ) : array() as $id ) {
					$id = is_numeric( is_string( $id ) ? trim( $id ) : $id ) ? (int) $id : 0;
					if ( $id > 0 && ! in_array( $id, $out, true ) && ( $is_default || ! is_callable( $cb ) || $cb( $id ) ) ) {
						$out[] = $id;
						if ( count( $out ) >= $max ) {
							break;
						}
					}
				}
				return $out;
			case 'icon':
				$icons = $ctx['icons'] ?? null;
				if ( ! is_string( $v ) || ! preg_match( '/^[a-z0-9-]{1,40}$/', $v ) ) {
					return (string) $default;
				}
				return ( null === $icons || in_array( $v, $icons, true ) ) ? $v : (string) $default;
			case 'link':
				return self::link( $v, is_array( $default ) ? $default : self::empty_for( 'link' ) );
			case 'product_source':
				return self::source( $v, is_array( $default ) ? $default : self::empty_for( 'product_source' ) );
			case 'order':
			case 'checks':
				// order = sıralama (boş = varsayılan sıra); checks = çoklu seçim (ör. ürün özetinde gizlenenler; boş = hiçbiri).
				// İkisi de seçenek değerlerinden tekrarsız liste. Metin gelirse JSON ya da virgüllü.
				if ( is_string( $v ) ) {
					$j = json_decode( $v, true );
					$v = is_array( $j ) ? $j : array_map( 'trim', explode( ',', $v ) );
				}
				if ( ! is_array( $v ) ) {
					return array();
				}
				$opts = self::options( $f, $ctx );
				$out  = array();
				foreach ( array_values( $v ) as $k ) {
					if ( is_string( $k ) && in_array( $k, $opts, true ) && ! in_array( $k, $out, true ) ) {
						$out[] = $k;
					}
				}
				return $out;
			case 'repeater':
				if ( ! is_array( $v ) || array_values( $v ) !== $v ) {
					return is_array( $default ) ? array_values( array_filter( $default, 'is_array' ) ) : array();
				}
				$max   = isset( $f['max'] ) ? (int) $f['max'] : 24;
				$items = array();
				foreach ( array_slice( $v, 0, $max ) as $row ) {
					if ( is_array( $row ) ) {
						$items[] = self::sanitize( (array) ( $f['fields'] ?? array() ), $row, $ctx );
					}
				}
				return $items;
		}
		return $default;
	}

	public static function text( string $s ): string {
		return trim( preg_replace( '/\s+/u', ' ', self::strip_ctrl( strip_tags( $s ) ) ) );
	}

	private static function strip_ctrl( string $s, bool $keep_newlines = false ): string {
		return (string) preg_replace( $keep_newlines ? '/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/u' : '/[\x00-\x1F\x7F]/u', $keep_newlines ? '' : ' ', $s );
	}

	public static function bool( $v ): bool {
		if ( is_bool( $v ) ) {
			return $v;
		}
		return in_array( is_scalar( $v ) ? strtolower( (string) $v ) : '', array( '1', 'true', 'on', 'yes' ), true );
	}

	private static function options( array $f, array $ctx ): array {
		$o = $f['options'] ?? array();
		if ( is_string( $o ) && str_starts_with( $o, '@' ) ) {
			$o = $ctx['lists'][ substr( $o, 1 ) ] ?? array();
		}
		$vals = array();
		foreach ( (array) $o as $k => $opt ) {
			// ["a","b"] ya da [{"value":"a","label":"A"}] biçimleri.
			$vals[] = is_array( $opt ) ? (string) ( $opt['value'] ?? '' ) : (string) $opt;
		}
		return $vals;
	}

	/** #rrggbb (küçük harfe) ya da belirteç adı; aksi halde null. */
	public static function color( $v ): ?string {
		if ( ! is_string( $v ) ) {
			return null;
		}
		$v = trim( $v );
		if ( preg_match( '/^#[0-9a-fA-F]{6}$/', $v ) ) {
			return strtolower( $v );
		}
		if ( preg_match( '/^#[0-9a-fA-F]{3}$/', $v ) ) {
			return strtolower( '#' . $v[1] . $v[1] . $v[2] . $v[2] . $v[3] . $v[3] );
		}
		return preg_match( '/^[a-z][a-z0-9-]{0,20}$/', $v ) ? $v : null;
	}

	/** Yalnız http(s) mutlak ya da kök-göreli (/...) adres; aksi halde ''. */
	public static function url( $v ): string {
		if ( ! is_string( $v ) ) {
			return '';
		}
		$v = trim( $v );
		if ( '' === $v || preg_match( '/[\s"\'<>\\\\`]/', $v ) ) {
			return '';
		}
		if ( preg_match( '#^https?://[^/]+#i', $v ) || preg_match( '#^/(?!/)#', $v ) || preg_match( '/^(mailto:|tel:)[^:]+$/i', $v ) || '#' === $v[0] ) {
			return $v;
		}
		return '';
	}

	private static function link( $v, array $default ): array {
		if ( ! is_array( $v ) ) {
			$v = is_string( $v ) ? array( 'url' => $v ) : array();
		}
		return array(
			'url'     => self::url( $v['url'] ?? ( $default['url'] ?? '' ) ),
			'label'   => self::text( (string) ( is_scalar( $v['label'] ?? null ) ? $v['label'] : ( $default['label'] ?? '' ) ) ),
			'new_tab' => self::bool( $v['new_tab'] ?? ( $default['new_tab'] ?? false ) ),
		);
	}

	private static function id_check( $v, $cb, bool $is_default ): int {
		$id = (int) ( is_numeric( $v ) ? $v : 0 );
		if ( $id <= 0 ) {
			return 0;
		}
		return ( $is_default || ! is_callable( $cb ) || $cb( $id ) ) ? $id : 0;
	}

	private static function source( $v, array $default ): array {
		$v    = is_array( $v ) ? $v : array();
		$type = in_array( $v['type'] ?? null, self::SOURCE_TYPES, true ) ? $v['type'] : ( in_array( $default['type'] ?? null, self::SOURCE_TYPES, true ) ? $default['type'] : 'latest' );
		$ids  = array();
		foreach ( (array) ( $v['ids'] ?? array() ) as $id ) {
			if ( is_numeric( $id ) && (int) $id > 0 ) {
				$ids[] = (int) $id;
			}
		}
		$limit = is_numeric( $v['limit'] ?? null ) ? (int) $v['limit'] : (int) ( $default['limit'] ?? 8 );
		return array(
			'type'    => $type,
			'term'    => is_numeric( $v['term'] ?? null ) ? max( 0, (int) $v['term'] ) : 0,
			'ids'     => array_slice( array_values( array_unique( $ids ) ), 0, 48 ),
			'limit'   => max( 1, min( 24, $limit ) ),
			'orderby' => in_array( $v['orderby'] ?? null, self::SOURCE_ORDERBY, true ) ? $v['orderby'] : 'default',
		);
	}

	/** WordPress çalışma zamanı bağlamı. */
	public static function wp_ctx(): array {
		static $ctx = null;
		if ( null !== $ctx ) {
			return $ctx;
		}
		$ctx = array(
			'kses'              => 'wp_kses_post',
			'unfiltered'        => static fn() => current_user_can( 'unfiltered_html' ),
			'attachment_exists' => fn( $id ) => 'attachment' === get_post_type( $id ),
			'menu_exists'       => fn( $id ) => (bool) wp_get_nav_menu_object( $id ),
			'term_exists'       => fn( $id, $tax ) => (bool) term_exists( (int) $id, $tax ),
			'product_exists'    => fn( $id ) => 'product' === get_post_type( (int) $id ),
			'icons'             => Icons::names(),
			'lists'             => Registry::lists(),
		);
		return $ctx;
	}
}
