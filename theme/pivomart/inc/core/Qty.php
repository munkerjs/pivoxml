<?php
/**
 * Adet kuralları (saf, birim testli).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Qty {

	/**
	 * En az adet stoktan büyükse stok kadar (müşteri kalan stoğu alabilsin; "en az 24" deyip 12 stokla hiç
	 * satılamamak yerine). Stok takipsiz, ön siparişe açık ya da stok yoksa kural olduğu gibi kalır.
	 *
	 * @param int      $min        Kuraldaki en az adet.
	 * @param int|null $stock      Stok adedi (takip yoksa null).
	 * @param bool     $backorders Ön sipariş açık mı.
	 */
	public static function cap_min( int $min, ?int $stock, bool $backorders ): int {
		if ( $min <= 1 || null === $stock || $backorders || $stock < 1 ) {
			return $min;
		}
		return min( $min, $stock );
	}

	/**
	 * "10'lu", "12'li", "6'lı", "3'lü": sayının okunuşundaki son kelimenin ünlüsüne göre ek (büyük ünlü uyumu).
	 */
	public static function pack_label( int $n ): string {
		$ones = array( 1 => 'li', 'li', 'lü', 'lü', 'li', 'lı', 'li', 'li', 'lu' );
		$tens = array( 1 => 'lu', 'li', 'lu', 'lı', 'li', 'lı', 'li', 'li', 'lı' );
		$n    = max( 1, $n );
		if ( $n % 10 ) {
			$suffix = $ones[ $n % 10 ];
		} elseif ( $n % 100 ) {
			$suffix = $tens[ intdiv( $n % 100, 10 ) ];
		} elseif ( $n % 1000 ) {
			$suffix = 'lü'; // yüz
		} elseif ( $n % 1000000 ) {
			$suffix = 'li'; // bin
		} else {
			$suffix = 'lu'; // milyon
		}
		return $n . "'" . $suffix;
	}
}
