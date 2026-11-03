<?php
/**
 * "Nereden alınır" — aynı ürünün birden çok platformdaki teklifleri (SAF; WordPress'siz birim testli).
 *
 * PivoXML `_pa_offers` metasını yazar: JSON [{platform, label, marketplace, url, click?, unavailable?}], ana teklif İLK sırada
 * (panel: apps/web/src/lib/affiliate/links.ts buildOffersMeta). Meta yoksa (eski yayın) ürünün kendi bağlantısı tek teklif sayılır.
 * Kurallar: yalnız https bağlantı; satışta olmayan teklif düğmesi gösterilmez (hepsi öyleyse ana teklif kalır); aynı platform birden
 * çok kez varsa pazaryeri adı da yazılır (ör. "Amazon · amazon.de"). Fiyat YOK (güvenli mod).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Ham `_pa_offers` → temiz liste (en çok 8; bağlantısız/tekrar eden atılır). */
function pa_clean_offers( $raw ): array {
	$out  = array();
	$seen = array();
	foreach ( pa_json_list( $raw ) as $o ) {
		if ( ! is_array( $o ) ) {
			continue;
		}
		$url = pa_https( $o['url'] ?? '' );
		if ( '' === $url || isset( $seen[ $url ] ) ) {
			continue;
		}
		$seen[ $url ] = true;
		$key          = strtolower( pa_str( $o['platform'] ?? '', 40 ) );
		$out[]        = array(
			'key'         => preg_match( '/^[a-z0-9]+$/', $key ) ? $key : '',
			'label'       => pa_str( $o['label'] ?? '', 40 ),
			'marketplace' => strtolower( pa_str( $o['marketplace'] ?? '', 80 ) ),
			'url'         => $url,
			'click'       => pa_https( $o['click'] ?? '' ),
			'unavailable' => ! empty( $o['unavailable'] ),
		);
		if ( count( $out ) >= 8 ) {
			break;
		}
	}
	return $out;
}

/**
 * Temiz teklifler + yedek (ürünün kendi bağlantısı) → gösterilecek teklifler. Her teklif: url, click, unavailable, marketplace,
 * platform ([key, name, dan, da] — pa_platform), dup (aynı platform birden çok kez). İlk eleman ANA tekliftir.
 *
 * @param array $offers   pa_clean_offers çıktısı.
 * @param array $fallback ['url' => …, 'click' => …, 'platform' => pa_platform(…), 'unavailable' => bool] — meta yoksa kullanılır.
 */
function pa_offers_resolve( array $offers, array $fallback ): array {
	$list = array();
	foreach ( $offers as $o ) {
		$p = pa_platform( (string) ( $o['key'] ?? '' ), (string) ( $o['marketplace'] ?? '' ), (string) ( $o['url'] ?? '' ) );
		if ( '' === $p['name'] && '' !== ( $o['label'] ?? '' ) ) {
			$p = array( 'key' => '', 'name' => $o['label'], 'dan' => pa_tr_suffix( $o['label'], 'dan' ), 'da' => pa_tr_suffix( $o['label'], 'da' ) );
		}
		$list[] = array(
			'url'         => (string) $o['url'],
			'click'       => (string) ( $o['click'] ?? '' ),
			'unavailable' => ! empty( $o['unavailable'] ),
			'marketplace' => (string) ( $o['marketplace'] ?? '' ),
			'platform'    => $p,
		);
	}
	if ( ! $list ) {
		$url = (string) ( $fallback['url'] ?? '' );
		if ( '' === $url ) {
			return array();
		}
		$list[] = array(
			'url'         => $url,
			'click'       => (string) ( $fallback['click'] ?? '' ),
			'unavailable' => ! empty( $fallback['unavailable'] ),
			'marketplace' => (string) ( $fallback['marketplace'] ?? '' ),
			'platform'    => is_array( $fallback['platform'] ?? null ) ? $fallback['platform'] : pa_platform( '', '', $url ),
		);
	}
	$available = array_values( array_filter( $list, static fn( $o ) => ! $o['unavailable'] ) );
	if ( ! $available ) {
		$available = array( $list[0] );
	}
	$count = array();
	foreach ( $available as $o ) {
		$k           = '' !== $o['platform']['key'] ? $o['platform']['key'] : $o['platform']['name'];
		$count[ $k ] = ( $count[ $k ] ?? 0 ) + 1;
	}
	foreach ( $available as $i => $o ) {
		$k                      = '' !== $o['platform']['key'] ? $o['platform']['key'] : $o['platform']['name'];
		$available[ $i ]['dup'] = ( $count[ $k ] ?? 0 ) > 1;
	}
	return $available;
}

/**
 * Düğme metni anahtarı: Amazon teklifinde "satın al" (pa_buy), diğer platformlarda "… gör" (pa_offer_view).
 * Kart / yapışkan çubuk gibi kısa bağlamlarda verilen anahtar korunur.
 */
function pa_offer_text_key( array $offer, string $requested = 'pa_buy' ): string {
	if ( 'pa_buy' !== $requested ) {
		return $requested;
	}
	return 'amazon' === ( $offer['platform']['key'] ?? '' ) ? 'pa_buy' : 'pa_offer_view';
}

/**
 * Ortaklık açıklaması metin anahtarları: yalnız Amazon → Amazon'un zorunlu cümlesi; Amazon + başka platform → Amazon cümlesi +
 * genel cümle; Amazon yok → genel cümle.
 */
function pa_disclosure_keys( array $offers ): array {
	$amazon = false;
	$other  = false;
	foreach ( $offers as $o ) {
		if ( 'amazon' === ( $o['platform']['key'] ?? '' ) ) {
			$amazon = true;
		} else {
			$other = true;
		}
	}
	if ( $amazon && $other ) {
		return array( 'pa_disclosure_amazon', 'pa_disclosure' );
	}
	return $amazon ? array( 'pa_disclosure_amazon' ) : array( 'pa_disclosure' );
}
