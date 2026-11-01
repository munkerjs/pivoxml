<?php
/**
 * Bülten aboneliği — saf yardımcılar (WordPress'ten bağımsız, birim testli).
 * E-posta doğrulama/normalleştirme ve dışa aktarım satırları (İYS'ye yüklemeye uygun sütunlarla).
 *
 * @package Pivomart
 */

namespace Pivomart;

final class Newsletter {

	/** Küçük harfe çevrilmiş geçerli e-posta ya da ''. */
	public static function email( string $v ): string {
		$v = strtolower( trim( $v ) );
		if ( strlen( $v ) > 190 || ! preg_match( '/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/', $v ) ) {
			return '';
		}
		return $v;
	}

	/**
	 * Aynı posta kutusuna giden e-posta varyasyonlarını tek biçime indirir (hoş geldin kodu tekrarını önlemek için):
	 * "+etiket" atılır; Gmail'de noktalar yok sayılır, googlemail.com = gmail.com.
	 */
	public static function canonical( string $v ): string {
		$v = self::email( $v );
		if ( '' === $v ) {
			return '';
		}
		list( $local, $domain ) = explode( '@', $v, 2 );
		$local = explode( '+', $local, 2 )[0];
		if ( 'googlemail.com' === $domain ) {
			$domain = 'gmail.com';
		}
		if ( 'gmail.com' === $domain ) {
			$local = str_replace( '.', '', $local );
		}
		return '' === $local ? $v : $local . '@' . $domain;
	}

	/** CSV hücresi: elektronik tabloda formül olarak çalışmasın (=, +, -, @ ile başlayan değerler). */
	public static function cell( string $v ): string {
		return '' !== $v && false !== strpos( "=+-@\t\r", $v[0] ) ? "'" . $v : $v;
	}

	/**
	 * Dışa aktarım satırları (ilk satır başlık).
	 *
	 * @param object[] $rows email, status (1 abone / 0 ayrıldı), source, consent_at, unsub_at
	 * @return array<int, string[]>
	 */
	public static function csv_rows( array $rows, string $tz ): array {
		$zone = new \DateTimeZone( $tz );
		$fmt  = static fn( int $ts ): string => $ts > 0 ? ( new \DateTimeImmutable( '@' . $ts ) )->setTimezone( $zone )->format( 'Y-m-d H:i:s' ) : '';
		$out  = array( array( 'E-posta', 'Durum', 'Kaynak', 'Onay tarihi', 'Ayrılma tarihi', 'İYS Tip', 'İYS Kaynak', 'İYS Durum', 'İYS Alıcı Tipi' ) );
		foreach ( $rows as $r ) {
			$on    = 1 === (int) $r->status;
			$out[] = array(
				self::cell( (string) $r->email ),
				$on ? 'Abone' : 'Ayrıldı',
				self::cell( (string) $r->source ),
				$fmt( (int) $r->consent_at ),
				$fmt( (int) $r->unsub_at ),
				'EPOSTA',
				'HS_WEB',
				$on ? 'ONAY' : 'RET',
				'BIREYSEL',
			);
		}
		return $out;
	}
}
