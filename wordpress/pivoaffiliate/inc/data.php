<?php
/**
 * `_pa_*` ürün metalarını okuyan yardımcılar. PivoXML JSON yazar; burada doğrulanıp temizlenir (bozuk/boş → []),
 * şablonlar yalnız temiz diziyle çalışır ve boş bölümü basmaz. Saf fonksiyonlar (pa_clean_*) birim testlidir.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** JSON metni (ya da zaten dizi) → dizi; geçersizse []. */
function pa_json_list( $raw ): array {
	if ( is_array( $raw ) ) {
		return array_values( $raw );
	}
	if ( ! is_string( $raw ) || '' === trim( $raw ) ) {
		return array();
	}
	$v = json_decode( $raw, true );
	return is_array( $v ) ? array_values( $v ) : array();
}

function pa_str( $v, int $max = 2000 ): string {
	if ( ! is_scalar( $v ) ) {
		return '';
	}
	$s = trim( preg_replace( '/\s+/u', ' ', (string) $v ) ?? '' );
	return function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max ) : substr( $s, 0, $max );
}

/** string[] — boşlar ve tekrarlar atılır. */
function pa_clean_strings( $raw, int $limit = 20, int $max = 400 ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $v ) {
		$s = pa_str( $v, $max );
		if ( '' !== $s && ! in_array( $s, $out, true ) ) {
			$out[] = $s;
		}
	}
	return array_slice( $out, 0, $limit );
}

/** Öne çıkanlar: {title, tone: positive|mixed|negative, text}. Başlıksız kart atılır; bilinmeyen ton → mixed. */
function pa_clean_highlights( $raw ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $h ) {
		if ( ! is_array( $h ) ) {
			continue;
		}
		$title = pa_str( $h['title'] ?? '', 80 );
		if ( '' === $title ) {
			continue;
		}
		$tone  = pa_str( $h['tone'] ?? '', 20 );
		$out[] = array(
			'title' => $title,
			'tone'  => in_array( $tone, array( 'positive', 'mixed', 'negative' ), true ) ? $tone : 'mixed',
			'text'  => pa_str( $h['text'] ?? '', 600 ),
		);
	}
	return array_slice( $out, 0, 8 );
}

/** Teknik özellikler: {name, value}; ikisi de dolu olmalı. */
function pa_clean_specs( $raw ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $s ) {
		if ( ! is_array( $s ) ) {
			continue;
		}
		$n = pa_str( $s['name'] ?? '', 80 );
		$v = pa_str( $s['value'] ?? '', 500 );
		if ( '' !== $n && '' !== $v ) {
			$out[] = array( 'name' => $n, 'value' => $v );
		}
	}
	return array_slice( $out, 0, 60 );
}

/** Videolar: {url, thumb, title}; yalnız https adresler. */
function pa_clean_videos( $raw ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $v ) {
		if ( ! is_array( $v ) ) {
			continue;
		}
		$url = pa_str( $v['url'] ?? '', 1000 );
		if ( ! preg_match( '#^https://#i', $url ) ) {
			continue;
		}
		$thumb = pa_str( $v['thumb'] ?? '', 1000 );
		$out[] = array(
			'url'   => $url,
			'thumb' => preg_match( '#^https://#i', $thumb ) ? $thumb : '',
			'title' => pa_str( $v['title'] ?? '', 200 ),
			'mp4'   => (bool) preg_match( '#\.mp4(\?|$)#i', $url ),
		);
	}
	return array_slice( $out, 0, 12 );
}

/** SSS: {q, a}; ikisi de dolu olmalı. */
function pa_clean_faq( $raw ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $f ) {
		if ( ! is_array( $f ) ) {
			continue;
		}
		$q = pa_str( $f['q'] ?? '', 300 );
		$a = pa_str( $f['a'] ?? '', 2000 );
		if ( '' !== $q && '' !== $a ) {
			$out[] = array( 'q' => $q, 'a' => $a );
		}
	}
	return array_slice( $out, 0, 20 );
}

/** Ürünün affiliate verisi (şablonlar için tek seferde). */
function pa_product_data( int $id ): array {
	$m = static fn( string $k ) => get_post_meta( $id, $k, true );
	return array(
		'verdict'    => pa_str( $m( '_pa_verdict' ), 800 ),
		'best_for'   => pa_clean_strings( $m( '_pa_best_for' ), 8, 60 ),
		'highlights' => pa_clean_highlights( $m( '_pa_highlights' ) ),
		'pros'       => pa_clean_strings( $m( '_pa_pros' ), 10 ),
		'cons'       => pa_clean_strings( $m( '_pa_cons' ), 10 ),
		'specs'      => pa_clean_specs( $m( '_pa_specs' ) ),
		'videos'     => pa_clean_videos( $m( '_pa_videos' ) ),
		'faq'        => pa_clean_faq( $m( '_pa_faq' ) ),
		'updated'    => pa_str( $m( '_pa_updated' ), 40 ),
		'brand'      => pa_str( $m( '_vst_brand' ), 120 ),
		'unavailable' => '1' === (string) $m( '_pa_unavailable' ),
	);
}

/** Harici (affiliate) ürün mü? Detay şablonu ve buton davranışı yalnız bunlarda değişir. */
function pa_is_affiliate( $product ): bool {
	return $product instanceof WC_Product && $product->is_type( 'external' );
}
