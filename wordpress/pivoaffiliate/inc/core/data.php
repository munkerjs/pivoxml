<?php
/**
 * `_pa_*` ürün metalarının temizlenmesi (SAF; WordPress'siz birim testli).
 * PivoXML JSON yazar; burada doğrulanır (bozuk/boş → []), şablonlar yalnız temiz diziyle çalışır ve boş bölümü basmaz.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** JSON metni (ya da zaten dizi) → liste; geçersizse []. */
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

/** Tek satır düz metin: etiketsiz, boşluklar tekleştirilmiş, en çok $max karakter. */
function pa_str( $v, int $max = 2000 ): string {
	if ( ! is_scalar( $v ) ) {
		return '';
	}
	$s = strip_tags( (string) $v );
	$s = trim( preg_replace( '/\s+/u', ' ', $s ) ?? '' );
	return function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max ) : substr( $s, 0, $max );
}

/** Yalnız https adres (aksi halde ''). */
function pa_https( $v ): string {
	$u = pa_str( $v, 1000 );
	return preg_match( '#^https://[^\s"\'<>]+$#i', $u ) ? $u : '';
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

/** Öne çıkanlar (müşteri yorumları özeti): {title, tone: positive|mixed|negative, text}. Başlıksız atılır; bilinmeyen ton → mixed. */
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

/** YouTube video kimliği (watch?v=, youtu.be/, embed/, shorts/); yoksa ''. */
function pa_youtube_id( string $url ): string {
	if ( preg_match( '#^https://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/|youtube-nocookie\.com/embed/)([A-Za-z0-9_-]{11})#', $url, $m ) ) {
		return $m[1];
	}
	return '';
}

/**
 * Videolar: {url, thumb, title} → + kind: mp4 (dosya, <video>) | youtube (tıklayınca yüklenen gömme) | stream (m3u8 vb.;
 * sayfada oynatılmaz, platformda izle bağlantısı). Yalnız https.
 */
function pa_clean_videos( $raw ): array {
	$out = array();
	foreach ( pa_json_list( $raw ) as $v ) {
		if ( ! is_array( $v ) ) {
			continue;
		}
		$url = pa_https( $v['url'] ?? '' );
		if ( '' === $url ) {
			continue;
		}
		$yt    = pa_youtube_id( $url );
		$kind  = '' !== $yt ? 'youtube' : ( preg_match( '#\.(mp4|webm)(\?|$)#i', $url ) ? 'mp4' : 'stream' );
		$thumb = pa_https( $v['thumb'] ?? '' );
		if ( '' === $thumb && '' !== $yt ) {
			$thumb = 'https://i.ytimg.com/vi/' . $yt . '/hqdefault.jpg';
		}
		$out[] = array(
			'url'   => $url,
			'thumb' => $thumb,
			'title' => pa_str( $v['title'] ?? '', 200 ),
			'kind'  => $kind,
			'yt'    => $yt,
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

/**
 * Ham meta dizisinden (anahtar → değer) temiz ürün verisi. Şablonlar yalnız bunu kullanır.
 *
 * @param array<string,mixed> $m Meta değerleri (get_post_meta tekil).
 */
function pa_clean_product_meta( array $m ): array {
	return array(
		'verdict'     => pa_str( $m['_pa_verdict'] ?? '', 800 ),
		'best_for'    => pa_clean_strings( $m['_pa_best_for'] ?? '', 8, 60 ),
		'highlights'  => pa_clean_highlights( $m['_pa_highlights'] ?? '' ),
		'pros'        => pa_clean_strings( $m['_pa_pros'] ?? '', 10 ),
		'cons'        => pa_clean_strings( $m['_pa_cons'] ?? '', 10 ),
		'specs'       => pa_clean_specs( $m['_pa_specs'] ?? '' ),
		'videos'      => pa_clean_videos( $m['_pa_videos'] ?? '' ),
		'faq'         => pa_clean_faq( $m['_pa_faq'] ?? '' ),
		'updated'     => pa_str( $m['_pa_updated'] ?? '', 40 ),
		'brand'       => pa_str( $m['_vst_brand'] ?? '', 120 ),
		'asin'        => pa_str( $m['_pa_asin'] ?? '', 40 ),
		'marketplace' => strtolower( pa_str( $m['_pa_marketplace'] ?? '', 80 ) ),
		'platform'    => strtolower( pa_str( $m['_pa_platform'] ?? '', 40 ) ),
		'click'       => pa_https( $m['_pa_click'] ?? '' ),
		'unavailable' => '1' === (string) ( $m['_pa_unavailable'] ?? '' ),
		'offers_raw'  => pa_clean_offers( $m['_pa_offers'] ?? '' ),
	);
}

/** Okuma süresi (dakika, en az 1): ~200 kelime/dk. */
function pa_reading_minutes( string $html ): int {
	$words = preg_split( '/\s+/u', trim( strip_tags( $html ) ), -1, PREG_SPLIT_NO_EMPTY );
	return max( 1, (int) ceil( count( $words ?: array() ) / 200 ) );
}
