<?php
/**
 * Fiyat geçmişi hesapları (saf). Geçmiş: [{price, ts}] artan zaman sırasıyla; her kayıt bir sonrakine kadar geçerli.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Pricing {

	const WINDOW = 30 * 86400;

	/** Son 30 günde geçerli olmuş en düşük fiyat (şimdiki dahil). */
	public static function lowest_30d( array $history, float $current, int $now ): float {
		$from   = $now - self::WINDOW;
		$lowest = $current;
		$n      = count( $history );
		for ( $i = 0; $i < $n; $i++ ) {
			$end = $history[ $i + 1 ]['ts'] ?? $now;
			if ( $end > $from ) {
				$lowest = min( $lowest, (float) $history[ $i ]['price'] );
			}
		}
		return $lowest;
	}

	/**
	 * İndirimden önceki 30 günün en düşük fiyatı (AB Omnibus / "önceki fiyat" kuralı): şimdiki fiyatın geçerli
	 * olmaya başladığı andan önceki 30 günde geçerli olmuş en düşük fiyat. Öncesi bilinmiyorsa null (gösterilmez).
	 */
	public static function prior_lowest_30d( array $history, float $current, int $now ): ?float {
		$n     = count( $history );
		$start = $now;
		for ( $i = $n - 1; $i >= 0; $i-- ) {
			if ( abs( (float) $history[ $i ]['price'] - $current ) >= 0.005 ) {
				break;
			}
			$start = (int) $history[ $i ]['ts'];
		}
		$from   = $start - self::WINDOW;
		$lowest = null;
		for ( $i = 0; $i < $n; $i++ ) {
			$beg = (int) $history[ $i ]['ts'];
			$end = $history[ $i + 1 ]['ts'] ?? $now;
			if ( $beg < $start && $end > $from ) {
				$lowest = null === $lowest ? (float) $history[ $i ]['price'] : min( $lowest, (float) $history[ $i ]['price'] );
			}
		}
		return $lowest;
	}

	/**
	 * "Fiyatı düştü": şimdiki fiyat son 30 gün içinde başladı ve ondan önceki 30 günün EN DÜŞÜK fiyatı bile şimdikinden
	 * en az %1 yüksek (üstü çizili fiyatla aynı kural). 100 → 120 → 100 gibi kısa bir zam sonrası dönüş "düşüş" sayılmaz.
	 */
	public static function dropped( array $history, float $current, int $now ): bool {
		$start = $now;
		for ( $i = count( $history ) - 1; $i >= 0; $i-- ) {
			if ( abs( (float) $history[ $i ]['price'] - $current ) >= 0.005 ) {
				break;
			}
			$start = (int) $history[ $i ]['ts'];
		}
		if ( $start <= $now - self::WINDOW ) {
			return false;
		}
		$ref = self::prior_lowest_30d( $history, $current, $now );
		return null !== $ref && $ref >= $current * 1.01;
	}
}
