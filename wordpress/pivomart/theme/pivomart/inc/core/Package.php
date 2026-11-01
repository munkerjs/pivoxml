<?php
/**
 * Kurulum paketi yardımcıları (PivoXML Mağaza Kurucu). Saf PHP — WordPress çağrısı yok; çözücü dışarıdan verilir.
 *
 * Paket içindeki başvurular kurulum anında sitenin kimliklerine çevrilir:
 *   "@img:<ref>"       → paketle indirilen görselin ek kimliği
 *   "@cat:<slug>"      → product_cat, "@brand:<slug>" → product_brand, "@tag:<slug>" → product_tag terim kimliği
 *   "@sku:<sku>"       → ürün kimliği (kimlik listesinde bulunamayan düşer)
 *   "@pageid:<slug>"   → sayfa kimliği
 *   "@catlink:<slug>", "@brandlink:<slug>", "@pagelink:<slug>", "@listlink:<slug>" → bağlantı nesnesi {url,label,new_tab}
 *     (bağlantı nesnesinin "url" alanında kullanılırsa yalnız adres çözülür, etiket korunur)
 * Demo yer tutucuları ("@cat1", "@topcats:N", "@page:…") burada çözülmez; ardından pm_demo_resolve çalışır.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Package {

	const REF   = '/^@(img|cat|brand|tag|sku|pageid|catlink|brandlink|pagelink|listlink):([A-Za-z0-9._\/-]{1,120})$/';
	const LINKS = array( 'catlink', 'brandlink', 'pagelink', 'listlink' );
	const TERMS = array( 'category' => 'cat', 'brand' => 'brand', 'tag' => 'tag' );

	/**
	 * Değerdeki başvuruları çözer. $resolve( kind, key ) → kimlik (int) / adres (string) / null (bulunamadı).
	 * Bulunamayanlar $missing'e "kind:key" olarak eklenir.
	 *
	 * @param mixed    $v       Değer.
	 * @param callable $resolve Çözücü.
	 * @param array    $missing Rapor (başvuru ile).
	 * @return mixed
	 */
	public static function resolve( $v, callable $resolve, array &$missing ) {
		if ( is_string( $v ) ) {
			if ( ! preg_match( self::REF, $v, $m ) ) {
				return $v;
			}
			$r = $resolve( $m[1], $m[2] );
			if ( null === $r || '' === $r || 0 === $r ) {
				$missing[] = $m[1] . ':' . $m[2];
				return in_array( $m[1], self::LINKS, true ) ? self::link( '/' ) : 0;
			}
			return in_array( $m[1], self::LINKS, true ) ? self::link( (string) $r ) : $r;
		}
		if ( ! is_array( $v ) ) {
			return $v;
		}
		// Ürün kaynağı: kimlik listesinde bulunamayan ürün düşer; kaynağı hiç çözülemezse çok satanlara dönülür.
		if ( isset( $v['type'] ) && is_string( $v['type'] ) && ( isset( $v['term'] ) || isset( $v['ids'] ) ) ) {
			$src = $v;
			if ( isset( self::TERMS[ $src['type'] ], $src['term'] ) ) {
				$src['term'] = self::resolve( $src['term'], $resolve, $missing );
				if ( ! $src['term'] ) {
					return array( 'type' => 'best_selling', 'limit' => $src['limit'] ?? 12 );
				}
			}
			if ( 'ids' === $src['type'] && isset( $src['ids'] ) && is_array( $src['ids'] ) ) {
				$ids = array();
				foreach ( $src['ids'] as $id ) {
					$r = self::resolve( $id, $resolve, $missing );
					if ( is_int( $r ) && $r > 0 ) {
						$ids[] = $r;
					}
				}
				if ( ! $ids ) {
					return array( 'type' => 'best_selling', 'limit' => $src['limit'] ?? 12 );
				}
				$src['ids'] = $ids;
			}
			foreach ( $src as $k => $x ) {
				if ( 'term' !== $k && 'ids' !== $k ) {
					$src[ $k ] = self::resolve( $x, $resolve, $missing );
				}
			}
			return $src;
		}
		$out = array();
		foreach ( $v as $k => $x ) {
			// Bağlantı nesnesinin adresi başvuruysa yalnız adres çözülür, etiket/yeni sekme korunur: {url:"@catlink:x", label:"…"}.
			if ( 'url' === $k && is_string( $x ) && preg_match( self::REF, $x, $m ) && in_array( $m[1], self::LINKS, true ) ) {
				$out[ $k ] = self::resolve( $x, $resolve, $missing )['url'];
				continue;
			}
			$out[ $k ] = self::resolve( $x, $resolve, $missing );
		}
		return $out;
	}

	public static function link( string $url, string $label = '' ): array {
		return array( 'url' => $url, 'label' => $label, 'new_tab' => false );
	}

	/**
	 * Ayarları noktalı yollara açar (iç içe ya da "a.b" anahtarlı). $known( yol ) true dönen yolda durulur (değer = o alan).
	 *
	 * @return array<string,mixed>
	 */
	public static function flatten( array $set, callable $known, string $pre = '' ): array {
		$out = array();
		foreach ( $set as $k => $v ) {
			$p = '' === $pre ? (string) $k : $pre . '.' . $k;
			if ( $known( $p ) || ! is_array( $v ) || ! $v || array_is_list( $v ) ) {
				$out[ $p ] = $v;
				continue;
			}
			$out += self::flatten( $v, $known, $p );
		}
		return $out;
	}

	/**
	 * Doğrulamada düşen öğeler (bilinmeyen bileşen / varyant): "bölüm/öğe (bileşen:varyant)".
	 *
	 * @return string[]
	 */
	public static function dropped( array $raw, array $clean ): array {
		$kept = array();
		foreach ( (array) ( $clean['sections'] ?? array() ) as $s ) {
			foreach ( (array) ( $s['items'] ?? array() ) as $it ) {
				$kept[ ( $s['id'] ?? '' ) . '/' . ( $it['id'] ?? '' ) ] = true;
			}
		}
		$out = array();
		foreach ( (array) ( $raw['sections'] ?? array() ) as $s ) {
			foreach ( is_array( $s['items'] ?? null ) ? $s['items'] : array() as $it ) {
				$key = ( $s['id'] ?? '' ) . '/' . ( is_array( $it ) ? ( $it['id'] ?? '' ) : '' );
				if ( ! isset( $kept[ $key ] ) ) {
					$out[] = $key . ' (' . ( $it['c'] ?? '?' ) . ':' . ( $it['v'] ?? '?' ) . ')';
				}
			}
		}
		return $out;
	}

	/**
	 * Paket düzen anahtarı: "page:@slug" → [page, slug], "page:15" → [id, 15], diğer yuvalar → [slot, ad]; geçersiz → null.
	 *
	 * @return array{0:string,1:string}|null
	 */
	public static function page_slot( string $key ): ?array {
		if ( preg_match( '/^page:@([a-z0-9-]{1,80})$/', $key, $m ) ) {
			return array( 'page', $m[1] );
		}
		if ( preg_match( '/^page:(\d+)$/', $key, $m ) ) {
			return array( 'id', $m[1] );
		}
		if ( preg_match( '/^(home|footer)$/', $key ) ) {
			return array( 'slot', $key );
		}
		return null;
	}
}
