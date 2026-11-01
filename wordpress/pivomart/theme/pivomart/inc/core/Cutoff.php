<?php
/**
 * Kargo kesim saati: "Saat 15:00'e kadar verilen siparişler bugün kargoda" sayacı (saf).
 * Yalnız hafta içi ve saat geçmemişse kalan saniyeyi döner.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Cutoff {

	public static function remaining( string $hhmm, int $now_ts, string $tz = 'Europe/Istanbul' ): ?int {
		if ( ! preg_match( '/^([01]\d|2[0-3]):([0-5]\d)$/', $hhmm, $m ) ) {
			return null;
		}
		$zone = new \DateTimeZone( $tz );
		$now  = ( new \DateTimeImmutable( '@' . $now_ts ) )->setTimezone( $zone );
		if ( (int) $now->format( 'N' ) >= 6 ) {
			return null;
		}
		$cut  = $now->setTime( (int) $m[1], (int) $m[2] );
		$diff = $cut->getTimestamp() - $now_ts;
		return $diff > 0 ? $diff : null;
	}
}
