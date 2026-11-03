<?php
/**
 * Kategori vitrini (components/category-showcase) saf kuralları: öğe görseli önceliği ve slider ayarları.
 * WordPress'siz; çağıran taraf kimlikleri hazırlar (birim testli: tests/unit/CategoryShowcaseTest.php).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class CategoryShowcase {

	/** Görünür öğe sayısı sınırları (cihaz başına) ve varsayılanlar. */
	const PER = array(
		'lg' => array( 2, 10, 6 ),
		'md' => array( 1, 8, 4 ),
		'sm' => array( 1, 5, 3 ),
	);

	/**
	 * Öğe görseli önceliği: öğede seçilen görsel/ikon > kategorinin kendi görseli (eklendiyse) > "görsel için ürün"ün fotoğrafı >
	 * (eski davranış) kategorideki ilk ürünün görseli. $auto pahalıdır, yalnız gerekirse çağrılır. 0 = görsel yok.
	 *
	 * @param int      $own         Öğede seçilen görsel (ek kimliği).
	 * @param int      $product_img Seçilen ürünün öne çıkan görseli (ürün silinmiş/yayında değilse 0).
	 * @param int      $term_img    Kategorinin WooCommerce görseli.
	 * @param callable $auto        Otomatik ürün görseli: fn(): int.
	 */
	public static function image( int $own, int $product_img, int $term_img, callable $auto ): int {
		foreach ( array( $own, $term_img, $product_img ) as $id ) {
			if ( $id > 0 ) {
				return $id;
			}
		}
		return max( 0, (int) $auto() );
	}

	/**
	 * Slider ayarları (bileşen alanlarından): görünür öğe lg/md/sm, otomatik geçiş (ms; 0 = kapalı), oklar, noktalar, döngü.
	 *
	 * @param array $p Temizlenmiş bileşen alanları.
	 */
	public static function slider( array $p ): array {
		$out = array();
		foreach ( self::PER as $dev => $lim ) {
			$v           = $p[ 'per_' . $dev ] ?? null;
			$n           = is_numeric( $v ) ? (int) round( (float) $v ) : $lim[2];
			$out[ $dev ] = max( $lim[0], min( $lim[1], $n ) );
		}
		$sec          = is_numeric( $p['autoplay_delay'] ?? null ) ? (float) $p['autoplay_delay'] : 5;
		$out['auto']  = ! empty( $p['autoplay'] ) ? (int) round( max( 2, min( 20, $sec ) ) * 1000 ) : 0;
		$out['arrows'] = (bool) ( $p['arrows'] ?? true );
		$out['dots']   = (bool) ( $p['dots'] ?? false );
		$out['loop']   = (bool) ( $p['loop'] ?? true );
		return $out;
	}
}
