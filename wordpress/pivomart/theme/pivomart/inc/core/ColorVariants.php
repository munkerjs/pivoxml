<?php
/**
 * Renk seçenekleri (saf) — aynı ürünün diğer renklerini ADINDAN otomatik bulur (Trendyol/Hepsiburada tarzı renk kutucukları).
 *
 * "%100 emin" kuralı — iki ürün ancak şu durumda aynı ailedir:
 *  - adları, TEK bir renk ifadesi dışında kelimesi kelimesine aynıdır (büyük/küçük harf ve Türkçe İ/ı farkı hariç),
 *    renk ifadesi aynı yerdedir ve sözlükteki bir renktir (tek kelime, "Açık Mavi" gibi tonlu ya da "Siyah-Kırmızı" gibi bileşik),
 *  - markaları aynıdır (ikisinde de boş olabilir; biri boşsa aynı sayılmaz),
 *  - en az bir ortak kategorileri vardır,
 *  - renk dışında en az 2 kelime kalır.
 * Ailede aynı renkten iki ürün varsa o renk atılır (hangisi olduğu belli değil). Bir ürün birden çok aileye düşüyorsa (adında
 * iki renk var, iki yönde de eşi var) hiçbirine girmez. "Beyaz tahta", "yeşil çay" gibi kalıplar renk sayılmaz.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class ColorVariants {

	/** Tek kelimelik renkler (küçük harf, Türkçe). */
	const COLORS = array(
		'siyah', 'beyaz', 'kırmızı', 'mavi', 'yeşil', 'sarı', 'turuncu', 'mor', 'pembe', 'gri', 'kahverengi', 'lacivert',
		'turkuaz', 'bordo', 'bej', 'krem', 'lila', 'eflatun', 'fuşya', 'fuşia', 'mürdüm', 'haki', 'somon', 'mint', 'ekru', 'vizon',
		'antrasit', 'füme', 'şeffaf', 'altın', 'gümüş', 'bronz', 'gold', 'silver', 'petrol', 'indigo', 'leylak', 'mercan', 'hardal',
		'black', 'white', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'grey', 'gray', 'brown', 'navy', 'turquoise',
	);
	/** Ton sözcükleri: "Açık Mavi", "Neon Yeşil". */
	const SHADES = array( 'açık', 'koyu', 'neon', 'fosforlu', 'pastel', 'metalik', 'light', 'dark' );
	/** İki kelimelik renk adları. */
	const PAIRS = array( 'nar çiçeği', 'fıstık yeşili', 'çağla yeşili', 'su yeşili', 'gece mavisi', 'petrol mavisi', 'bebek mavisi', 'toz pembe', 'rose gold', 'gül kurusu' );
	/** Rengin ardından gelince renk değil, ürün türü olan kelimeler ("Beyaz Tahta Kalemi", "Yeşil Çay"). */
	const NOT_AFTER = array( 'tahta', 'eşya', 'çay', 'ışık', 'peynir', 'et' );
	const MAX_GROUP = 30;

	/** Türkçe küçük harf + baş/son noktalama atılır. */
	public static function norm( string $s ): string {
		$s = strtr( $s, array( 'I' => 'ı', 'İ' => 'i' ) );
		$s = function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
		return trim( $s, " \t\n\r\0\x0B.,;:!?\"'()[]{}" );
	}

	/** Ad → kelimeler [özgün, normal]; boş kelimeler atılır. */
	public static function tokens( string $name ): array {
		$out = array();
		foreach ( preg_split( '/\s+/u', trim( $name ) ) ?: array() as $t ) {
			$n = self::norm( $t );
			if ( '' !== $n ) {
				$out[] = array( trim( $t, " .,;:!?\"'()[]{}" ), $n );
			}
		}
		return $out;
	}

	private static function is_color_word( string $n ): bool {
		if ( in_array( $n, self::COLORS, true ) ) {
			return true;
		}
		// Bileşik: "siyah-kırmızı", "mavi/beyaz" — bütün parçalar renk.
		if ( preg_match( '#^[^\-/]+([\-/][^\-/]+)+$#u', $n ) ) {
			foreach ( preg_split( '#[\-/]#u', $n ) as $p ) {
				if ( ! in_array( $p, self::COLORS, true ) ) {
					return false;
				}
			}
			return true;
		}
		return false;
	}

	/** Addaki renk ifadeleri: [[başlangıç, uzunluk], …] (en uzun eşleşme; çakışmasız). */
	public static function spans( array $tok ): array {
		$out = array();
		$n   = count( $tok );
		for ( $i = 0; $i < $n; $i++ ) {
			$len = 0;
			if ( $i + 1 < $n && ( in_array( $tok[ $i ][1] . ' ' . $tok[ $i + 1 ][1], self::PAIRS, true ) || ( in_array( $tok[ $i ][1], self::SHADES, true ) && self::is_color_word( $tok[ $i + 1 ][1] ) ) ) ) {
				$len = 2;
			} elseif ( self::is_color_word( $tok[ $i ][1] ) ) {
				$len = 1;
			}
			if ( ! $len ) {
				continue;
			}
			$next = $tok[ $i + $len ][1] ?? '';
			$prev = $tok[ $i - 1 ][1] ?? '';
			// "Siyah Beyaz" (siyah-beyaz baskı) ve renk + ürün türü kalıpları renk seçeneği değildir.
			$bw = ( 'siyah' === $tok[ $i ][1] && 'beyaz' === $next ) || ( 'beyaz' === $tok[ $i ][1] && 'siyah' === $prev );
			if ( ! $bw && ! in_array( $next, self::NOT_AFTER, true ) ) {
				$out[] = array( $i, $len );
			}
			$i += $len - 1;
		}
		return $out;
	}

	/** Ad → aday anahtarlar: [[anahtar, renk (normal), renk (özgün yazım)], …]. */
	public static function candidates( string $name ): array {
		$tok = self::tokens( $name );
		$out = array();
		foreach ( self::spans( $tok ) as list( $i, $len ) ) {
			if ( count( $tok ) - $len < 2 ) {
				continue; // renk dışında en az 2 kelime
			}
			$key   = array_merge( array_column( array_slice( $tok, 0, $i ), 1 ), array( '#' ), array_column( array_slice( $tok, $i + $len ), 1 ) );
			$span  = array_slice( $tok, $i, $len );
			$out[] = array( implode( ' ', $key ), implode( ' ', array_column( $span, 1 ) ), self::label( implode( ' ', array_column( $span, 0 ) ) ) );
		}
		return $out;
	}

	/** Görünen renk adı: "MAVİ" → "Mavi", "açık mavi" → "Açık Mavi". */
	public static function label( string $s ): string {
		$s = self::norm( $s );
		return (string) preg_replace_callback(
			'/(^|[\s\-\/])(\p{Ll})/u',
			static fn( $m ) => $m[1] . ( 'i' === $m[2] ? 'İ' : ( function_exists( 'mb_strtoupper' ) ? mb_strtoupper( $m[2], 'UTF-8' ) : strtoupper( $m[2] ) ) ),
			$s
		);
	}

	/** Renk noktası için CSS rengi (bilinmeyen → null: o seçenek adıyla gösterilir). Bileşik renkte ilk iki parça. */
	const HEX = array(
		'siyah' => '#1f1f1f', 'beyaz' => '#ffffff', 'kırmızı' => '#d92b2b', 'mavi' => '#1f5fd1', 'yeşil' => '#239a46', 'sarı' => '#f5cf1a',
		'turuncu' => '#f28a1a', 'mor' => '#7b3fb5', 'pembe' => '#f07ab0', 'gri' => '#9a9a9a', 'kahverengi' => '#7a4a24', 'lacivert' => '#1c2a5c',
		'turkuaz' => '#21b3b0', 'bordo' => '#7a1830', 'bej' => '#e3d2b4', 'krem' => '#f4ecd6', 'lila' => '#c7a6e0', 'eflatun' => '#b07cc6',
		'fuşya' => '#e0218a', 'fuşia' => '#e0218a', 'mürdüm' => '#5e1d3f', 'haki' => '#7d7a45', 'somon' => '#f3907a', 'mint' => '#9fe2c5',
		'ekru' => '#efe7d3', 'vizon' => '#a39383', 'antrasit' => '#3b3e42', 'füme' => '#55585c', 'şeffaf' => 'transparent', 'altın' => '#c9a227',
		'gümüş' => '#bfc3c7', 'bronz' => '#a5713c', 'gold' => '#c9a227', 'silver' => '#bfc3c7', 'petrol' => '#1d5b67', 'indigo' => '#3f3fa8',
		'leylak' => '#c8a2d8', 'mercan' => '#f26f5a', 'hardal' => '#d1a52a', 'black' => '#1f1f1f', 'white' => '#ffffff', 'red' => '#d92b2b',
		'blue' => '#1f5fd1', 'green' => '#239a46', 'yellow' => '#f5cf1a', 'orange' => '#f28a1a', 'purple' => '#7b3fb5', 'pink' => '#f07ab0',
		'grey' => '#9a9a9a', 'gray' => '#9a9a9a', 'brown' => '#7a4a24', 'navy' => '#1c2a5c', 'turquoise' => '#21b3b0',
		'nar çiçeği' => '#e8473a', 'fıstık yeşili' => '#93c83e', 'çağla yeşili' => '#b5d36b', 'su yeşili' => '#7fd6c2', 'gece mavisi' => '#1b2550',
		'petrol mavisi' => '#1d5b67', 'bebek mavisi' => '#a9cdf0', 'toz pembe' => '#f2c4cf', 'rose gold' => '#d9a39a', 'gül kurusu' => '#c6858d',
	);

	/** Görünen renk adı → [css, css?] (bileşik: iki parça), bilinmiyorsa array(). Ton: açık = beyaza, koyu = siyaha karışım. */
	public static function swatch( string $label ): array {
		$n = self::norm( $label );
		if ( isset( self::HEX[ $n ] ) ) {
			return array( self::HEX[ $n ] );
		}
		$parts = preg_split( '#[\-/]#u', $n );
		if ( count( $parts ) > 1 ) {
			$out = array();
			foreach ( array_slice( $parts, 0, 2 ) as $p ) {
				if ( ! isset( self::HEX[ $p ] ) ) {
					return array();
				}
				$out[] = self::HEX[ $p ];
			}
			return $out;
		}
		$w = explode( ' ', $n );
		if ( 2 === count( $w ) && isset( self::HEX[ $w[1] ] ) && '#' === self::HEX[ $w[1] ][0] ) {
			$mix = array( 'açık' => array( 255, 0.45 ), 'light' => array( 255, 0.45 ), 'pastel' => array( 255, 0.55 ), 'koyu' => array( 0, 0.35 ), 'dark' => array( 0, 0.35 ) );
			if ( isset( $mix[ $w[0] ] ) ) {
				list( $to, $k ) = $mix[ $w[0] ];
				$rgb = array_map( 'hexdec', str_split( substr( self::HEX[ $w[1] ], 1 ), 2 ) );
				return array( vsprintf( '#%02x%02x%02x', array_map( static fn( $c ) => (int) round( $c + ( $to - $c ) * $k ), $rgb ) ) );
			}
			return array( self::HEX[ $w[1] ] ); // neon/fosforlu/metalik: ana renk
		}
		return array();
	}

	/**
	 * Elle gruplar + otomatik aileler. Ürün 'manual' => [group, color, hex] taşıyorsa (PivoXML Woo metası _pm_color_group/…):
	 *  - group "none" → renk eşleştirmesine KATILMAZ,
	 *  - aynı group'taki ürünler (≥2) elle aile olur, renk/kutucuk rengi PivoXML'den; tek kalan (eşi bu sitede yok) de otomatiğe GİRMEZ,
	 *  - manual'ı olmayanlar otomatik kurala (groups) girer.
	 * Çıktı: id => [group (32 hex), color, hex ('' = renk adından)].
	 */
	public static function resolve( array $products ): array {
		$manual = array();
		$auto   = array();
		foreach ( $products as $p ) {
			$m = $p['manual'] ?? null;
			$g = is_array( $m ) ? trim( (string) ( $m['group'] ?? '' ) ) : '';
			if ( '' === $g ) {
				$auto[] = $p;
			} elseif ( 'none' !== $g ) {
				$manual[ $g ][ (int) $p['id'] ] = array( trim( (string) ( $m['color'] ?? '' ) ), self::hex( (string) ( $m['hex'] ?? '' ) ) );
			}
		}
		$out = array();
		foreach ( self::groups( $auto ) as $id => $v ) {
			$out[ $id ] = $v + array( 'hex' => '' );
		}
		foreach ( $manual as $g => $members ) {
			$members = array_filter( $members, static fn( $v ) => '' !== $v[0] );
			if ( count( $members ) < 2 ) {
				continue;
			}
			foreach ( $members as $id => $v ) {
				$out[ $id ] = array( 'group' => md5( 'm:' . $g ), 'color' => mb_substr( $v[0], 0, 60 ), 'hex' => $v[1] );
			}
		}
		return $out;
	}

	/** "#RRGGBB" ya da ''. */
	public static function hex( string $v ): string {
		return preg_match( '/^#[0-9a-f]{6}$/i', trim( $v ) ) ? strtolower( trim( $v ) ) : '';
	}

	/**
	 * Ürünler → renk aileleri (otomatik). Girdi: [[id, name, brand, cats[]], …]. Çıktı: id => [group (32 hex), color (görünen ad)].
	 */
	public static function groups( array $products ): array {
		$fam = array();
		foreach ( $products as $p ) {
			$brand = self::norm( (string) ( $p['brand'] ?? '' ) );
			foreach ( self::candidates( (string) ( $p['name'] ?? '' ) ) as list( $key, $color, $label ) ) {
				$fam[ $brand . '|' . $key ][] = array( 'id' => (int) $p['id'], 'color' => $color, 'label' => $label, 'cats' => array_map( 'intval', (array) ( $p['cats'] ?? array() ) ) );
			}
		}
		$valid = array();
		foreach ( $fam as $key => $members ) {
			$valid[ $key ] = self::valid_members( $members );
		}
		$valid = array_filter( $valid );
		// Birden çok aileye düşen ürün belirsizdir → hiçbirine girmez; kalan aileler yeniden denetlenir.
		$seen = array();
		foreach ( $valid as $members ) {
			foreach ( $members as $m ) {
				$seen[ $m['id'] ] = ( $seen[ $m['id'] ] ?? 0 ) + 1;
			}
		}
		$out = array();
		foreach ( $valid as $key => $members ) {
			$members = self::valid_members( array_values( array_filter( $members, static fn( $m ) => 1 === $seen[ $m['id'] ] ) ) );
			$gid     = md5( $key );
			foreach ( $members as $m ) {
				$out[ $m['id'] ] = array( 'group' => $gid, 'color' => $m['label'] );
			}
		}
		return $out;
	}

	/** Aile üyeleri: aynı renkten iki ürün → o renk atılır; ortak kategori şart; en az 2 farklı renk; en çok MAX_GROUP. */
	private static function valid_members( array $members ): array {
		$count = array_count_values( array_column( $members, 'color' ) );
		$ids   = array();
		$uniq  = array();
		foreach ( $members as $m ) {
			if ( 1 === $count[ $m['color'] ] && ! isset( $ids[ $m['id'] ] ) ) {
				$ids[ $m['id'] ] = true;
				$uniq[]          = $m;
			}
		}
		if ( count( $uniq ) < 2 || count( $uniq ) > self::MAX_GROUP ) {
			return array();
		}
		$common = null;
		foreach ( $uniq as $m ) {
			$common = null === $common ? $m['cats'] : array_values( array_intersect( $common, $m['cats'] ) );
		}
		return $common ? $uniq : array();
	}
}
