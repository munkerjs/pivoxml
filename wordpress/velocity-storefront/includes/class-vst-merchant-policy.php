<?php
/**
 * Google Merchant "yanlış beyan" + muadil ürün kuralı (SaaS lib/merchantPolicy.ts ile AYNI mantık).
 *
 * Muadil (üçüncü taraf) ürün: başlık OEM markasıyla (HP, Canon…) BAŞLAMAZ, "orijinal" içermez, marka = üretici
 * (ör. PRINTPEN), OEM markası marka alanına yazılmaz. Geçersiz marka ("HP;CANON", "Noname") boş sayılır; mağaza adı
 * üçüncü taraf ürüne marka olarak YAZILMAZ (marka yok + identifier_exists=no, yanlış markadan iyidir).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Merchant_Policy
 */
class VST_Merchant_Policy {

	const OEM = array(
		'hp', 'hewlett packard', 'canon', 'brother', 'samsung', 'epson', 'xerox', 'lexmark', 'kyocera', 'ricoh', 'oki',
		'panasonic', 'sharp', 'konica minolta', 'konica', 'minolta', 'toshiba', 'dell', 'pantum', 'olivetti', 'utax',
		'triumph adler', 'develop', 'sindoh', 'riso', 'zebra', 'dymo', 'fellowes', 'gbc', 'royal sovereign',
	);
	const TYPE_WORDS = array(
		'toner', 'dolum', 'kiti', 'kit', 'mürekkep', 'mürekkebi', 'kartuş', 'kartuşu', 'kartuşları', 'yazar', 'kasa', 'şeridi', 'şerit',
		'kablo', 'etiketi', 'etiket', 'saat', 'kartı', 'drum', 'ünitesi', 'fotokondüktör', 'atık', 'kutusu', 'şişe', 'şişesi',
		'developer', 'fuser', 'kafa', 'kafası', 'baskı', 'ribbon', 'film', 'filmi', 'rulo', 'kağıt', 'kağıdı', 'silindir', 'chip', 'çip',
	);

	public static function norm( $s ) {
		$s = function_exists( 'mb_strtolower' ) ? mb_strtolower( (string) $s, 'UTF-8' ) : strtolower( (string) $s );
		$s = str_replace( array( 'ı', 'İ' ), 'i', $s );
		return trim( (string) preg_replace( '/\s+/u', ' ', $s ) );
	}

	public static function clean_brand( $b ) {
		$v = trim( (string) $b );
		if ( '' === $v || preg_match( '/[;|]/', $v ) || preg_match( '/^(no\s*-?\s*name|markasız|marka\s*yok|diğer|generic|-+|n\/?a)$/iu', $v ) ) {
			return '';
		}
		return $v;
	}

	public static function is_oem( $b ) {
		$t = self::norm( $b );
		if ( '' === $t ) {
			return false;
		}
		foreach ( self::OEM as $o ) {
			if ( $t === $o || 0 === strpos( $t, $o . ' ' ) || 0 === strpos( $t, $o . ';' ) ) {
				return true;
			}
		}
		return false;
	}

	public static function is_compatible( $title ) {
		// "uyumlu" tek başına değil (orijinal ürünlerde "P1102 Uyumlu" geçer) — yalnız "Uyumlu Toner/Kartuş…" (TS ile aynı).
		return (bool) preg_match( '/\b(muadil|compatible|yerine\s+geçer|eşdeğer|generic|third[\s-]?party)\b|\buyumlu\s+(toner|kartuş|kartuşu|mürekkep|mürekkebi|drum|şerit|şeridi|ribbon|fotokondüktör|developer|dolum)/iu', (string) $title );
	}

	/** Başlık OEM markasıyla başlıyor ya da "orijinal" içeriyor mu (muadil üründe ihlal). */
	public static function title_violates( $title ) {
		$t = self::norm( $title );
		foreach ( self::OEM as $o ) {
			if ( $t === $o || 0 === strpos( $t, $o . ' ' ) || 0 === strpos( $t, $o . '-' ) || 0 === strpos( $t, $o . '/' ) ) {
				return true;
			}
		}
		return (bool) preg_match( '/\b(orijinal|orjinal|original|genuine)\b/iu', (string) $title );
	}

	/** "HP 85A Muadil Toner Siyah" → "Muadil Toner HP 85A Siyah"; uygunsa dokunmaz. */
	public static function fix_title( $title ) {
		if ( ! self::title_violates( $title ) ) {
			return $title;
		}
		$t = trim( (string) preg_replace( '/\s{2,}/u', ' ', (string) preg_replace( '/\s*\b(orijinal|orjinal|original|genuine)\b\s*/iu', ' ', (string) $title ) ) );
		if ( ! self::title_violates( $t ) ) {
			return $t;
		}
		if ( ! preg_match( '/^(.*?)\s+(muadil|uyumlu)\s+(.*)$/iu', $t, $m ) ) {
			return 'Muadil ' . $t;
		}
		$words = preg_split( '/\s+/u', $m[3] );
		$n     = 0;
		$types = array_map( array( __CLASS__, 'norm' ), self::TYPE_WORDS ); // iki taraf da aynı normalizasyon (ı→i)
		while ( $n < count( $words ) && in_array( self::norm( $words[ $n ] ), $types, true ) ) {
			++$n;
		}
		$kw   = function_exists( 'mb_convert_case' ) ? mb_convert_case( $m[2], MB_CASE_TITLE, 'UTF-8' ) : ucfirst( $m[2] );
		$out  = implode( ' ', array_filter( array( $kw, implode( ' ', array_slice( $words, 0, $n ) ), $m[1], implode( ' ', array_slice( $words, $n ) ) ), 'strlen' ) );
		return (string) preg_replace( '/\s+([,)])/u', '$1', $out );
	}

	/**
	 * Feed/JSON-LD için başlık + marka. $maker = PivoXML'in yazdığı üretici markası (_vst_brand) — varsa en güvenilir.
	 *
	 * @return array{title:string,brand:string}
	 */
	public static function guard( $title, $site_brand, $maker = '' ) {
		$site  = self::clean_brand( $site_brand );
		$maker = self::clean_brand( $maker );
		$mismatch   = '' !== $maker && ! self::is_oem( $maker ) && ( '' === $site || self::is_oem( $site_brand ) || self::norm( $site ) !== self::norm( $maker ) );
		// Üretici markası OEM ise ürün orijinaldir (başlıkta açıkça "muadil" yoksa) → "Muadil" denmez, marka korunur.
		$oem_maker  = '' !== $maker && self::is_oem( $maker );
		$compatible = ( self::is_compatible( $title ) && ! ( $oem_maker && ! preg_match( '/\bmuadil\b/iu', (string) $title ) ) ) || ( $mismatch && ( '' === $site || self::is_oem( $site_brand ) ) );
		$brand      = $mismatch ? $maker : ( ( $compatible && self::is_oem( $site ) ) ? '' : $site );
		if ( $compatible && self::title_violates( $title ) ) {
			$title = self::fix_title( $title );
			if ( '' !== $brand && ! self::is_oem( $brand ) && 0 !== strpos( self::norm( $title ), self::norm( $brand ) ) ) {
				$title = $brand . ' ' . $title;
			}
		}
		return array( 'title' => (string) $title, 'brand' => (string) $brand );
	}
}
