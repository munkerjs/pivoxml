<?php
/**
 * Dil paketleri (SAF; birim testli). Sitede görünen her metin `lang/<dil>.php` paketinde bir anahtardır; koda metin
 * gömülmez. Kaynak İngilizce paketidir (anahtar listesi = en.php) — PivoXML Mağaza Kurucu tr/en dışındaki dillerde bu
 * paketi AI ile çevirip `texts.<anahtar>` geçersiz kılmaları olarak yazar (themeTexts.en.generated.json, build betiği üretir).
 *
 * Çözüm sırası: yönetici geçersiz kılması (texts.*) → seçili dil paketi → İngilizce paket.
 * Yer tutucular `{ad}` biçimindedir; platform için `{platform}`, Türkçede `{platform_dan}` / `{platform_da}` de olur.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Etkin dil (iki harf): ayar "auto"/boş ise WordPress yerel ayarından. */
function pa_lang_code( string $setting, string $locale ): string {
	$code = ( '' === $setting || 'auto' === $setting ) ? substr( $locale, 0, 2 ) : $setting;
	$code = strtolower( preg_replace( '/[^a-z]/i', '', $code ) ?? '' );
	return '' === $code ? 'en' : $code;
}

/** lang/<kod>.php → [anahtar => metin]; yoksa []. */
function pa_lang_pack( string $code ): array {
	static $cache = array();
	$code = preg_replace( '/[^a-z]/', '', strtolower( $code ) ) ?? '';
	if ( isset( $cache[ $code ] ) ) {
		return $cache[ $code ];
	}
	$f = dirname( __DIR__, 2 ) . '/lang/' . $code . '.php';
	$p = ( '' !== $code && is_file( $f ) ) ? include $f : array();
	return $cache[ $code ] = is_array( $p ) ? $p : array();
}

/** Geçerli metin anahtarları (İngilizce paket kaynaktır). */
function pa_text_keys(): array {
	return array_keys( pa_lang_pack( 'en' ) );
}

/** Tüm metinlerin çözülmüş hali. */
function pa_texts_resolve( array $pack, array $fallback, array $overrides ): array {
	$out = array();
	foreach ( $fallback as $k => $v ) {
		$o         = $overrides[ $k ] ?? null;
		$out[ $k ] = ( is_string( $o ) && '' !== trim( $o ) ) ? $o : ( isset( $pack[ $k ] ) && is_string( $pack[ $k ] ) ? $pack[ $k ] : (string) $v );
	}
	return $out;
}

/** {ad} yer tutucularını doldurur (bilinmeyen yer tutucu olduğu gibi kalmaz, silinir). */
function pa_fill( string $text, array $vars ): string {
	return (string) preg_replace_callback(
		'/\{([a-z_]+)\}/',
		static fn( $m ) => array_key_exists( $m[1], $vars ) ? (string) $vars[ $m[1] ] : '',
		$text
	);
}

/** Metindeki yer tutucular (sıralı, tekil); platform ekli biçimleri {platform} sayılır (dil karşılaştırması için). */
function pa_placeholders( string $text ): array {
	preg_match_all( '/\{([a-z_]+)\}/', $text, $m );
	$p = array_map( static fn( $x ) => in_array( $x, array( 'platform_dan', 'platform_da' ), true ) ? 'platform' : $x, $m[1] );
	$p = array_values( array_unique( $p ) );
	sort( $p );
	return $p;
}
