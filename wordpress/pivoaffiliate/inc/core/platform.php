<?php
/**
 * Platform (Amazon / Etsy / eBay …) çözümü — SAF, birim testli. Buton ve not metinleri platform adını
 * `{platform}` (ad), `{platform_dan}` ("Amazon'dan") ve `{platform_da}` ("Amazon'da") yer tutucularıyla alır.
 * Kaynak sırası: `_pa_platform` metası (PivoXML yazar) → `_pa_marketplace` alan adı → ürün bağlantısının alan adı.
 * Tanınmayan alan adında ad, alan adının ana etiketinden üretilir; Türkçe ekler ünlü uyumu kuralıyla.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Bilinen platformlar: ad + Türkçe ekli biçimler (okunuşa göre elle; kural tahmini bazı adlarda yanılır, ör. eBay). */
function pa_platforms(): array {
	return array(
		'amazon'      => array( 'name' => 'Amazon', 'dan' => "Amazon'dan", 'da' => "Amazon'da", 'hosts' => array( 'amazon', 'amzn' ) ),
		'etsy'        => array( 'name' => 'Etsy', 'dan' => "Etsy'den", 'da' => "Etsy'de", 'hosts' => array( 'etsy' ) ),
		'ebay'        => array( 'name' => 'eBay', 'dan' => "eBay'den", 'da' => "eBay'de", 'hosts' => array( 'ebay' ) ),
		'aliexpress'  => array( 'name' => 'AliExpress', 'dan' => "AliExpress'ten", 'da' => "AliExpress'te", 'hosts' => array( 'aliexpress' ) ),
		'walmart'     => array( 'name' => 'Walmart', 'dan' => "Walmart'tan", 'da' => "Walmart'ta", 'hosts' => array( 'walmart' ) ),
		'temu'        => array( 'name' => 'Temu', 'dan' => "Temu'dan", 'da' => "Temu'da", 'hosts' => array( 'temu' ) ),
		'bestbuy'     => array( 'name' => 'Best Buy', 'dan' => "Best Buy'dan", 'da' => "Best Buy'da", 'hosts' => array( 'bestbuy' ) ),
		'target'      => array( 'name' => 'Target', 'dan' => "Target'tan", 'da' => "Target'ta", 'hosts' => array( 'target' ) ),
		'hepsiburada' => array( 'name' => 'Hepsiburada', 'dan' => "Hepsiburada'dan", 'da' => "Hepsiburada'da", 'hosts' => array( 'hepsiburada' ) ),
		'trendyol'    => array( 'name' => 'Trendyol', 'dan' => "Trendyol'dan", 'da' => "Trendyol'da", 'hosts' => array( 'trendyol', 'ty' ) ),
	);
}

/** Adres ya da çıplak alan adı → küçük harf alan adı ("www." atılır); geçersizse ''. */
function pa_host( string $url_or_host ): string {
	$s = strtolower( trim( $url_or_host ) );
	if ( '' === $s ) {
		return '';
	}
	$host = str_contains( $s, '://' ) ? (string) parse_url( $s, PHP_URL_HOST ) : explode( '/', $s )[0];
	$host = preg_replace( '/^www\./', '', $host ) ?? '';
	return preg_match( '/^[a-z0-9.-]+\.[a-z]{2,}$/', $host ) ? $host : '';
}

/** Alan adının ana etiketi: "shop.example.co.uk" → "example", "amazon.com.tr" → "amazon". */
function pa_host_label( string $host ): string {
	$parts = array_values( array_filter( explode( '.', $host ), 'strlen' ) );
	$n     = count( $parts );
	if ( $n < 2 ) {
		return $parts[0] ?? '';
	}
	// İkinci düzey genel ekler (co.uk, com.tr, com.au …): bir etiket geri git.
	$sld = array( 'co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'ne', 'or', 'gen', 'web', 'biz', 'info' );
	$i   = $n - 2;
	if ( $n >= 3 && in_array( $parts[ $n - 2 ], $sld, true ) && strlen( $parts[ $n - 1 ] ) === 2 ) {
		$i = $n - 3;
	}
	return $parts[ $i ];
}

/** Bilinen platform anahtarı ya da ''. */
function pa_platform_key( string $hint, string $marketplace, string $url ): string {
	$all  = pa_platforms();
	$hint = strtolower( trim( $hint ) );
	if ( isset( $all[ $hint ] ) ) {
		return $hint;
	}
	foreach ( array( $marketplace, $url ) as $src ) {
		$label = pa_host_label( pa_host( $src ) );
		if ( '' === $label ) {
			continue;
		}
		foreach ( $all as $key => $p ) {
			if ( in_array( $label, $p['hosts'], true ) ) {
				return $key;
			}
		}
	}
	return '';
}

/** Türkçe küçük harf (I → ı, İ → i). */
function pa_tr_lower( string $s ): string {
	$s = strtr( $s, array( 'I' => 'ı', 'İ' => 'i' ) );
	return function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
}

/**
 * Özel ada Türkçe ayrılma (-dan/-den/-tan/-ten) ya da bulunma (-da/-de/-ta/-te) eki, kesme işaretiyle.
 * Son ünlü kalın (a ı o u) → a, ince (e i ö ü) → e; ünsüz yoksa/bilinmiyorsa kalın. Sert ünsüzle (fıstıkçı şahap; x = ks) biten → t.
 */
function pa_tr_suffix( string $word, string $type ): string {
	$w     = pa_tr_lower( trim( $word ) );
	$chars = preg_split( '//u', $w, -1, PREG_SPLIT_NO_EMPTY ) ?: array();
	$vowel = 'a';
	for ( $i = count( $chars ) - 1; $i >= 0; $i-- ) {
		if ( str_contains( 'aıou', $chars[ $i ] ) ) {
			$vowel = 'a';
			break;
		}
		if ( str_contains( 'eiöü', $chars[ $i ] ) ) {
			$vowel = 'e';
			break;
		}
	}
	$last = $chars ? $chars[ count( $chars ) - 1 ] : '';
	$cons = ( '' !== $last && str_contains( 'çfhkpsştx', $last ) ) ? 't' : 'd';
	return trim( $word ) . "'" . $cons . $vowel . ( 'dan' === $type ? 'n' : '' );
}

/**
 * Ürünün platformu: [key, name, dan, da]. Ad bulunamazsa ('' anahtar ve geçersiz adres) name ''.
 *
 * @param string $hint        `_pa_platform` metası.
 * @param string $marketplace `_pa_marketplace` (ör. amazon.com.tr).
 * @param string $url         Ürünün harici bağlantısı.
 */
function pa_platform( string $hint, string $marketplace, string $url ): array {
	$key = pa_platform_key( $hint, $marketplace, $url );
	if ( '' !== $key ) {
		$p = pa_platforms()[ $key ];
		return array( 'key' => $key, 'name' => $p['name'], 'dan' => $p['dan'], 'da' => $p['da'] );
	}
	$label = pa_host_label( pa_host( '' !== $marketplace ? $marketplace : $url ) );
	if ( '' === $label ) {
		$label = pa_host_label( pa_host( $url ) );
	}
	$name = '' === $label ? '' : ucfirst( $label );
	return array(
		'key'  => '',
		'name' => $name,
		'dan'  => '' === $name ? '' : pa_tr_suffix( $name, 'dan' ),
		'da'   => '' === $name ? '' : pa_tr_suffix( $name, 'da' ),
	);
}

/** Metin yer tutucuları için platform değişkenleri. */
function pa_platform_vars( array $p ): array {
	return array(
		'platform'     => (string) ( $p['name'] ?? '' ),
		'platform_dan' => (string) ( $p['dan'] ?? '' ),
		'platform_da'  => (string) ( $p['da'] ?? '' ),
	);
}
