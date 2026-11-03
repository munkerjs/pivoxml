<?php
/**
 * Teslimat kutusu hesabı (saf): kargoya veriliş günü + tahmini teslimat aralığı.
 * AYNI algoritmanın tarayıcı eşi: components/product-body/delivery.js — iki taraf tests/unit/fixtures/delivery-cases.json
 * vakalarıyla birlikte doğrulanır (php tests/unit/run.php + node tests/js/delivery.test.mjs). Birini değiştiren ötekini de değiştirir.
 *
 * Türkiye saati UTC+3 sabittir (yaz saati yok). Tarihler 'Y-m-d' metni.
 *
 * Kurallar:
 *  - Kesim saati varsa ve bugün kargo çıkış günüyse ve saat geçmemişse sayım bugünden başlar (kalan süre döner);
 *    aksi halde sıradaki çıkış gününden. Kesim saati yoksa sayım her zaman sıradaki çıkış gününden başlar (temkinli).
 *  - Hazırlık süresi N iş günü: sayım günü 1. gündür, kargoya veriliş N. çıkış günüdür.
 *  - Teslimat: kargo gününden sonra yol süresi kadar teslimat günü (min-max). Kapalı günler (resmi tatil, arife,
 *    mağazanın eklediği günler) ne çıkış ne teslimat günü sayılır (arife yarım gün → temkinli olarak tam kapalı).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Delivery {

	const OFFSET = 10800; // UTC+3

	/** Her yıl aynı günde olan resmi tatiller (AA-GG). 28 Ekim: Cumhuriyet Bayramı arifesi (yarım gün). */
	const FIXED = array( '01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-28', '10-29' );

	/**
	 * Dini bayramlar: arife günü (AA-GG) — Ramazan Bayramı arifeden sonraki 3 gün, Kurban Bayramı 4 gün.
	 * Kaynak: T.C. Diyanet İşleri Başkanlığı "Yılı Resmi Tatil Günleri" tabloları (2429 sayılı Kanun'a göre),
	 * https://vakithesaplama.diyanet.gov.tr/icerik.php?icerik=158 (2026), 159 (2027), 193 (2028), 194 (2029), 195 (2030)
	 * — 03.11.2026'da alındı. 2031 ve sonrası eklenene kadar yalnız sabit tatiller uygulanır.
	 */
	const RELIGIOUS = array(
		2026 => array( '03-19', '05-26' ),
		2027 => array( '03-08', '05-15' ),
		2028 => array( '02-25', '05-04' ),
		2029 => array( '02-13', '04-23' ),
		2030 => array( '02-03', '04-12' ),
	);

	/** Yılın kapalı günleri (resmi tatil + arife), sıralı 'Y-m-d'. */
	public static function holidays( int $year ): array {
		$out = array();
		foreach ( self::FIXED as $md ) {
			$out[] = $year . '-' . $md;
		}
		if ( isset( self::RELIGIOUS[ $year ] ) ) {
			foreach ( self::RELIGIOUS[ $year ] as $i => $arife ) {
				$t = self::ts( $year . '-' . $arife );
				for ( $d = 0; $d <= ( 0 === $i ? 3 : 4 ); $d++ ) {
					$out[] = gmdate( 'Y-m-d', $t + $d * 86400 );
				}
			}
		}
		$out = array_values( array_unique( $out ) );
		sort( $out );
		return $out;
	}

	/** Mağazanın eklediği kapalı günler: satır başına YYYY-AA-GG (geçersiz satır atlanır). */
	public static function parse_closed( string $text ): array {
		$out = array();
		foreach ( preg_split( '/[\r\n,;]+/', $text ) as $line ) {
			$line = trim( $line );
			if ( preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $line, $m ) && checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) {
				$out[] = $line;
			}
		}
		$out = array_values( array_unique( $out ) );
		sort( $out );
		return $out;
	}

	/** [$from, $from + $days] aralığındaki kapalı günler (sayfaya yalnız bu pencere gömülür). */
	public static function window( string $from, int $days, array $extra = array() ): array {
		$a   = self::ts( $from );
		$b   = $a + $days * 86400;
		$all = array_merge( self::holidays( (int) gmdate( 'Y', $a ) ), self::holidays( (int) gmdate( 'Y', $b ) ), $extra );
		$out = array_values( array_unique( array_filter( $all, static fn( $d ) => self::ts( $d ) >= $a && self::ts( $d ) <= $b ) ) );
		sort( $out );
		return $out;
	}

	/**
	 * @param array $o now (unix sn), lead (iş günü), cut ('SS:DD' | ''), ship (ISO gün no'ları 1-7), deliv (1-7),
	 *                 closed ('Y-m-d'[]), transit ([min, max] | null).
	 * @return array{today:string, ship:string, left:?int, eta:?array}|null Çıkış günü bulunamazsa null.
	 */
	public static function estimate( array $o ): ?array {
		$now    = (int) $o['now'];
		$lead   = max( 1, (int) ( $o['lead'] ?? 1 ) );
		$ship   = array_map( 'intval', (array) ( $o['ship'] ?? array() ) );
		$deliv  = array_map( 'intval', (array) ( $o['deliv'] ?? array() ) );
		$closed = array_flip( (array) ( $o['closed'] ?? array() ) );
		$is     = static fn( int $d, array $days ): bool => in_array( (int) gmdate( 'N', $d ), $days, true ) && ! isset( $closed[ gmdate( 'Y-m-d', $d ) ] );
		$next   = static function ( int $d, array $days ) use ( $is ): ?int {
			for ( $i = 0; $i < 60; $i++ ) {
				$d += 86400;
				if ( $is( $d, $days ) ) {
					return $d;
				}
			}
			return null;
		};
		$day0 = intdiv( $now + self::OFFSET, 86400 ) * 86400; // Türkiye tarihinin gece yarısı (UTC sayısıyla).
		$left = null;
		$d    = null;
		if ( preg_match( '/^([01]\d|2[0-3]):([0-5]\d)$/', (string) ( $o['cut'] ?? '' ), $m ) && $is( $day0, $ship ) ) {
			$cut = $day0 + (int) $m[1] * 3600 + (int) $m[2] * 60 - self::OFFSET;
			if ( $now < $cut ) {
				$d    = $day0;
				$left = $cut - $now;
			}
		}
		$d = $d ?? $next( $day0, $ship );
		for ( $i = 1; null !== $d && $i < $lead; $i++ ) {
			$d = $next( $d, $ship );
		}
		if ( null === $d ) {
			return null;
		}
		$eta = null;
		$t   = $o['transit'] ?? null;
		if ( is_array( $t ) && 2 === count( $t ) ) {
			$min = max( 0, (int) $t[0] );
			$max = max( $min, (int) $t[1] );
			$add = static function ( int $from, int $n ) use ( $next, $deliv ): ?int {
				for ( $i = 0; null !== $from && $i < $n; $i++ ) {
					$from = $next( $from, $deliv );
				}
				return $from;
			};
			$a = $add( $d, $min );
			$b = $add( $d, $max );
			$eta = null !== $a && null !== $b ? array( gmdate( 'Y-m-d', $a ), gmdate( 'Y-m-d', $b ) ) : null;
		}
		return array( 'today' => gmdate( 'Y-m-d', $day0 ), 'ship' => gmdate( 'Y-m-d', $d ), 'left' => $left, 'eta' => $eta );
	}

	/**
	 * Gün etiketi: bugün / yarın / 6 gün içinde gün adı / daha uzaksa "Perşembe, 6 Kasım".
	 *
	 * @param array $n today, tomorrow, days (Pazartesi…Pazar, 7), months (12).
	 */
	public static function day_label( string $ymd, string $today, array $n ): string {
		$diff = (int) round( ( self::ts( $ymd ) - self::ts( $today ) ) / 86400 );
		if ( 0 === $diff ) {
			return (string) $n['today'];
		}
		if ( 1 === $diff ) {
			return (string) $n['tomorrow'];
		}
		return $diff > 1 && $diff <= 6 ? (string) $n['days'][ (int) gmdate( 'N', self::ts( $ymd ) ) - 1 ] : self::date_label( $ymd, $n );
	}

	/** "Perşembe, 6 Kasım" */
	public static function date_label( string $ymd, array $n ): string {
		$t = self::ts( $ymd );
		return $n['days'][ (int) gmdate( 'N', $t ) - 1 ] . ', ' . (int) gmdate( 'j', $t ) . ' ' . $n['months'][ (int) gmdate( 'n', $t ) - 1 ];
	}

	/** Teslimat aralığı: aynı gün → "Perşembe, 6 Kasım"; aynı ay → "6-7 Kasım"; ay değişiyorsa "30 Kasım - 2 Aralık". */
	public static function range_label( string $a, string $b, array $n ): string {
		if ( $a === $b ) {
			return self::date_label( $a, $n );
		}
		$ta = self::ts( $a );
		$tb = self::ts( $b );
		$ma = $n['months'][ (int) gmdate( 'n', $ta ) - 1 ];
		$mb = $n['months'][ (int) gmdate( 'n', $tb ) - 1 ];
		return $ma === $mb ? (int) gmdate( 'j', $ta ) . '-' . (int) gmdate( 'j', $tb ) . ' ' . $mb : (int) gmdate( 'j', $ta ) . ' ' . $ma . ' - ' . (int) gmdate( 'j', $tb ) . ' ' . $mb;
	}

	/** Kalan süre: "1 sa 05 dk" ya da bir saatten azsa "52 dk" (en az 1 dk). */
	public static function left_label( int $sec, string $tpl_h, string $tpl_m ): string {
		$h = intdiv( $sec, 3600 );
		$m = intdiv( $sec % 3600, 60 );
		if ( 0 === $h ) {
			return str_replace( '{dakika}', (string) max( 1, $m ), $tpl_m );
		}
		return str_replace( array( '{saat}', '{dakika}' ), array( (string) $h, str_pad( (string) $m, 2, '0', STR_PAD_LEFT ) ), $tpl_h );
	}

	/** 'Y-m-d' → o günün UTC gece yarısı. */
	public static function ts( string $ymd ): int {
		$p = array_map( 'intval', explode( '-', $ymd ) );
		return (int) gmmktime( 0, 0, 0, $p[1] ?? 1, $p[2] ?? 1, $p[0] );
	}
}
