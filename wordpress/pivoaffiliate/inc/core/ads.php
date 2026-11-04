<?php
/**
 * Reklam yardımcıları (SAF; birim testli): metin içi yerleşim noktaları ve AdSense yayıncı kimliği.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/**
 * Metin içine yer imi koyar: $after. paragraftan sonra, $repeat > 0 ise her $repeat paragrafta bir (en çok $max kez).
 * Yalnız ÜST DÜZEY `</p>` sayılır — liste, tablo, alıntı, figür içindeki paragraflar sayılmaz (reklam onların içine girmez).
 * Son paragraftan sonra yer imi konmaz (yazının sonu ayrı alan). Dönüş: [html, konulan yer imi sayısı].
 */
function pa_ads_inject( string $html, string $marker, int $after, int $repeat = 0, int $max = 3 ): array {
	if ( '' === $html || $after < 1 || $max < 1 ) {
		return array( $html, 0 );
	}
	$parts = preg_split( '~(</?(?:p|ul|ol|table|blockquote|figure|div|details|pre)\b[^>]*>)~i', $html, -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY );
	if ( ! $parts ) {
		return array( $html, 0 );
	}
	$depth = 0; // p dışındaki kapsayıcıların derinliği
	$ends  = array(); // üst düzey </p> parçalarının dizinleri
	foreach ( $parts as $i => $tok ) {
		if ( ! preg_match( '~^<(/?)(p|ul|ol|table|blockquote|figure|div|details|pre)\b~i', $tok, $m ) ) {
			continue;
		}
		$tag = strtolower( $m[2] );
		if ( 'p' === $tag ) {
			if ( '/' === $m[1] && 0 === $depth ) {
				$ends[] = $i;
			}
			continue;
		}
		$depth = max( 0, $depth + ( '/' === $m[1] ? -1 : 1 ) );
	}
	$total = count( $ends );
	$put   = array();
	for ( $n = $after; $n < $total && count( $put ) < $max; $n += max( 1, $repeat ) ) {
		$put[] = $ends[ $n - 1 ];
		if ( $repeat < 1 ) {
			break;
		}
	}
	foreach ( $put as $idx ) {
		$parts[ $idx ] .= $marker;
	}
	return array( implode( '', $parts ), count( $put ) );
}

/** "ca-pub-123…" ya da "pub-123…" → "ca-pub-123…"; geçersiz → ''. */
function pa_ads_client( string $v ): string {
	$v = trim( $v );
	if ( preg_match( '~^(?:ca-)?(pub-[0-9]{10,20})$~', $v, $m ) ) {
		return 'ca-' . $m[1];
	}
	return '';
}

/** Kullanıcının yapıştırdığı birim kodu yayıncı kimliği içeriyorsa onu bulur (otomatik betik için). */
function pa_ads_client_from_code( string $code ): string {
	return preg_match( '~(ca-pub-[0-9]{10,20})~', $code, $m ) ? $m[1] : '';
}
