<?php
/**
 * Türkiye'nin 81 ili (saf): plaka sırası, coğrafi bölge ve il merkezi koordinatı (yaklaşık, 2 ondalık).
 * Teslimat kutusu yol süresi sınıfını (aynı il / aynı bölge / diğer / uzak) ve "Konumumu kullan" ile en yakın ili
 * buradan hesaplar. Konumdan il tarayıcıda bulunur (aynı tablo JSON olarak sayfaya gömülür); dış servis yok.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Provinces {

	/** Bölgeler (indeks = LIST'teki bölge numarası). 5 ve 6 "uzak" sayılır. */
	const REGIONS = array( 'Marmara', 'Ege', 'Akdeniz', 'İç Anadolu', 'Karadeniz', 'Doğu Anadolu', 'Güneydoğu Anadolu' );

	const FAR_REGIONS = array( 5, 6 );

	/** Plaka sırasıyla (indeks + 1 = plaka): [ad, bölge, enlem, boylam]. */
	const LIST = array(
		array( 'Adana', 2, 37.00, 35.32 ), array( 'Adıyaman', 6, 37.76, 38.28 ), array( 'Afyonkarahisar', 1, 38.76, 30.54 ),
		array( 'Ağrı', 5, 39.72, 43.05 ), array( 'Amasya', 4, 40.65, 35.83 ), array( 'Ankara', 3, 39.93, 32.86 ),
		array( 'Antalya', 2, 36.89, 30.71 ), array( 'Artvin', 4, 41.18, 41.82 ), array( 'Aydın', 1, 37.84, 27.85 ),
		array( 'Balıkesir', 0, 39.65, 27.88 ), array( 'Bilecik', 0, 40.14, 29.98 ), array( 'Bingöl', 5, 38.88, 40.50 ),
		array( 'Bitlis', 5, 38.40, 42.11 ), array( 'Bolu', 4, 40.74, 31.61 ), array( 'Burdur', 2, 37.72, 30.29 ),
		array( 'Bursa', 0, 40.19, 29.06 ), array( 'Çanakkale', 0, 40.15, 26.41 ), array( 'Çankırı', 3, 40.60, 33.62 ),
		array( 'Çorum', 4, 40.55, 34.95 ), array( 'Denizli', 1, 37.78, 29.09 ), array( 'Diyarbakır', 6, 37.91, 40.22 ),
		array( 'Edirne', 0, 41.68, 26.56 ), array( 'Elazığ', 5, 38.67, 39.22 ), array( 'Erzincan', 5, 39.75, 39.49 ),
		array( 'Erzurum', 5, 39.90, 41.27 ), array( 'Eskişehir', 3, 39.78, 30.52 ), array( 'Gaziantep', 6, 37.07, 37.38 ),
		array( 'Giresun', 4, 40.91, 38.39 ), array( 'Gümüşhane', 4, 40.46, 39.48 ), array( 'Hakkari', 5, 37.58, 43.74 ),
		array( 'Hatay', 2, 36.20, 36.16 ), array( 'Isparta', 2, 37.76, 30.55 ), array( 'Mersin', 2, 36.81, 34.64 ),
		array( 'İstanbul', 0, 41.01, 28.98 ), array( 'İzmir', 1, 38.42, 27.14 ), array( 'Kars', 5, 40.60, 43.10 ),
		array( 'Kastamonu', 4, 41.38, 33.78 ), array( 'Kayseri', 3, 38.73, 35.48 ), array( 'Kırklareli', 0, 41.74, 27.22 ),
		array( 'Kırşehir', 3, 39.15, 34.16 ), array( 'Kocaeli', 0, 40.77, 29.92 ), array( 'Konya', 3, 37.87, 32.48 ),
		array( 'Kütahya', 1, 39.42, 29.98 ), array( 'Malatya', 5, 38.35, 38.31 ), array( 'Manisa', 1, 38.61, 27.43 ),
		array( 'Kahramanmaraş', 2, 37.58, 36.94 ), array( 'Mardin', 6, 37.31, 40.74 ), array( 'Muğla', 1, 37.22, 28.36 ),
		array( 'Muş', 5, 38.75, 41.51 ), array( 'Nevşehir', 3, 38.62, 34.71 ), array( 'Niğde', 3, 37.97, 34.68 ),
		array( 'Ordu', 4, 40.98, 37.88 ), array( 'Rize', 4, 41.02, 40.52 ), array( 'Sakarya', 0, 40.69, 30.44 ),
		array( 'Samsun', 4, 41.29, 36.33 ), array( 'Siirt', 6, 37.93, 41.94 ), array( 'Sinop', 4, 42.03, 35.15 ),
		array( 'Sivas', 3, 39.75, 37.02 ), array( 'Tekirdağ', 0, 40.98, 27.51 ), array( 'Tokat', 4, 40.31, 36.55 ),
		array( 'Trabzon', 4, 41.00, 39.72 ), array( 'Tunceli', 5, 39.11, 39.55 ), array( 'Şanlıurfa', 6, 37.16, 38.79 ),
		array( 'Uşak', 1, 38.68, 29.41 ), array( 'Van', 5, 38.50, 43.38 ), array( 'Yozgat', 3, 39.82, 34.81 ),
		array( 'Zonguldak', 4, 41.45, 31.79 ), array( 'Aksaray', 3, 38.37, 34.03 ), array( 'Bayburt', 4, 40.26, 40.23 ),
		array( 'Karaman', 3, 37.18, 33.22 ), array( 'Kırıkkale', 3, 39.85, 33.51 ), array( 'Batman', 6, 37.88, 41.13 ),
		array( 'Şırnak', 6, 37.52, 42.46 ), array( 'Bartın', 4, 41.64, 32.34 ), array( 'Ardahan', 5, 41.11, 42.70 ),
		array( 'Iğdır', 5, 39.92, 44.04 ), array( 'Yalova', 0, 40.65, 29.27 ), array( 'Karabük', 4, 41.20, 32.62 ),
		array( 'Kilis', 6, 36.72, 37.12 ), array( 'Osmaniye', 2, 37.07, 36.25 ), array( 'Düzce', 4, 40.84, 31.16 ),
	);

	/** Adreslerde geçen eski/kısa adlar → plaka. */
	const ALIASES = array( 'icel' => 33, 'afyon' => 3, 'maras' => 46, 'urfa' => 63, 'antep' => 27 );

	public static function valid( $plate ): bool {
		return is_numeric( $plate ) && (int) $plate >= 1 && (int) $plate <= 81;
	}

	public static function name( int $plate ): string {
		return self::valid( $plate ) ? self::LIST[ $plate - 1 ][0] : '';
	}

	public static function region( int $plate ): ?int {
		return self::valid( $plate ) ? self::LIST[ $plate - 1 ][1] : null;
	}

	/** WooCommerce Türkiye il kodu ("TR34") → plaka (34); geçersizse 0. */
	public static function from_state( string $state ): int {
		return preg_match( '/^TR(\d{2})$/', strtoupper( trim( $state ) ), $m ) && self::valid( (int) $m[1] ) ? (int) $m[1] : 0;
	}

	/** Türkçe küçük harf + aksan katlama (eşleştirme için). */
	public static function fold( string $s ): string {
		$s = strtr( $s, array( 'İ' => 'i', 'I' => 'ı', 'Ş' => 'ş', 'Ğ' => 'ğ', 'Ü' => 'ü', 'Ö' => 'ö', 'Ç' => 'ç', 'Â' => 'â', 'Î' => 'î', 'Û' => 'û' ) );
		$s = function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
		return strtr( $s, array( 'ı' => 'i', 'ş' => 's', 'ğ' => 'g', 'ü' => 'u', 'ö' => 'o', 'ç' => 'c', 'â' => 'a', 'î' => 'i', 'û' => 'u' ) );
	}

	/**
	 * Serbest adres metninde geçen il (metinde EN SONDA geçen; adreslerde il genelde sondadır): "… Şişli/İstanbul" → 34.
	 * Bulunamazsa 0.
	 */
	public static function find_in_text( string $text ): int {
		$t = ' ' . preg_replace( '/[^a-z0-9]+/', ' ', self::fold( $text ) ) . ' ';
		$names = array();
		foreach ( self::LIST as $i => $p ) {
			$names[ preg_replace( '/[^a-z0-9]+/', ' ', self::fold( $p[0] ) ) ] = $i + 1;
		}
		$names += self::ALIASES;
		$best  = 0;
		$where = -1;
		foreach ( $names as $n => $plate ) {
			$pos = strrpos( $t, ' ' . $n . ' ' );
			if ( false !== $pos && $pos > $where ) {
				$where = $pos;
				$best  = (int) $plate;
			}
		}
		return $best;
	}

	/** Yol süresi sınıfı: same (aynı il) · region (aynı bölge) · far (Doğu/Güneydoğu'ya ya da oradan) · other. */
	public static function transit_class( int $from, int $to ): string {
		if ( ! self::valid( $from ) || ! self::valid( $to ) ) {
			return '';
		}
		if ( $from === $to ) {
			return 'same';
		}
		$a = self::region( $from );
		$b = self::region( $to );
		if ( $a === $b ) {
			return 'region';
		}
		return in_array( $a, self::FAR_REGIONS, true ) || in_array( $b, self::FAR_REGIONS, true ) ? 'far' : 'other';
	}

	/** Koordinata en yakın il merkezi (eşdikdörtgen yaklaşımı; ülke ölçeğinde yeterli). */
	public static function nearest( float $lat, float $lon ): int {
		$best = 0;
		$min  = INF;
		$k    = cos( deg2rad( $lat ) );
		foreach ( self::LIST as $i => $p ) {
			$dx = ( $lon - $p[3] ) * $k;
			$dy = $lat - $p[2];
			$d  = $dx * $dx + $dy * $dy;
			if ( $d < $min ) {
				$min  = $d;
				$best = $i + 1;
			}
		}
		return $best;
	}
}
