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
}
