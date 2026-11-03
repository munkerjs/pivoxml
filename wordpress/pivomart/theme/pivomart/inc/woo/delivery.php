<?php
/**
 * Ürün sayfası teslimat kutusu (Pivomart → Ürün sayfası → Teslimat kutusu; varsayılan KAPALI).
 *
 *   [logo] 1 sa 52 dk içinde sipariş verirsen tahmini bugün kargoda
 *   [takvim] Tahmini Perşembe, 6 Kasım kapında
 *   [konum] Teslimat adresi: Şişli, İstanbul ›   → il listesi (aranabilir) + "Konumumu kullan"
 *
 * Hesap saf sınıfta (Pivomart\Delivery, birim testli) ve aynısı tarayıcıda (product-body/delivery.js): sayfa önbellekte
 * beklese de saat/gün doğru kalsın diye kutu ilk çizimden sonra istemcide yeniden hesaplanır. Konumdan il yalnız
 * tarayıcıda, gömülü il merkezleriyle bulunur (dış servis yok, sunucuya gitmez — KVKK). Seçilen il localStorage'da.
 *
 * Kutu açıkken PivoXML'in "X iş günü içinde kargoda" satırı (öncelik 25, compat/pivoxml.php) ve kesim saati sayacı
 * (pm_part_cutoff) gizlenir. Kutu yalnız stoktan hemen gönderilen üründe çıkar (stokta değil / ön sipariş / mağazadan
 * uzun hazırlık süresi = kutu yok, o üründe eski satırlar aynen kalır). Merchant: tüm cümleler "Tahmini"; gün sayıları
 * yalnız Mağaza bilgileri ve bu ayarlardan; firma adı/logosu yalnız ayardan.
 *
 * @package Pivomart
 */

use Pivomart\Delivery;
use Pivomart\Facts;
use Pivomart\Provinces;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** Metnin ham hâli (yönetici metni ya da varsayılan; {değişken}ler doldurulmamış). */
function pm_txt_raw( string $key ): string {
	$own = Settings::get( 'texts.' . $key );
	return is_string( $own ) ? $own : (string) ( pm_texts()[ $key ]['d'] ?? '' );
}

/** Bu üründe teslimat kutusu çizilecek mi? (Ürün başına bir kez hesaplanır.) */
function pm_dbox_active( $p ): bool {
	static $memo = array();
	// Ürün özeti göster/gizle listesinde gizliyse kutu kapalı sayılır: PivoXML teslimat satırı ve kesim sayacı geri gelir.
	if ( ! $p instanceof WC_Product || ! Settings::get( 'product.delivery_box', false ) || ( function_exists( 'pm_summary_hidden' ) && in_array( 'delivery_box', pm_summary_hidden(), true ) ) ) {
		return false;
	}
	$id = $p->get_id();
	if ( ! isset( $memo[ $id ] ) ) {
		$global      = (int) Facts::get( 'hazirlik_gunu' );
		$lead        = pm_product_lead_days( $p );
		$cut         = (string) Facts::get( 'kesim_saati' );
		$has_cut     = (bool) preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', $cut );
		$memo[ $id ] = $p->is_in_stock() && ! $p->is_on_backorder( 1 ) && $lead <= max( 1, $global ) && ( $has_cut || $lead >= 1 )
			&& (bool) apply_filters( 'pm_delivery_box_enabled', true, $p );
	}
	return $memo[ $id ];
}

/** Gönderim ili (ayar; boşsa Mağaza bilgileri adresinden). 0 = bilinmiyor. */
function pm_dbox_origin(): int {
	$o = (string) Settings::get( 'product.dbox.origin', '' );
	return Provinces::valid( $o ) ? (int) $o : Provinces::find_in_text( (string) Facts::get( 'adres' ) );
}

/** Giriş yapmış üyenin kayıtlı teslimat (yoksa fatura) adresindeki il + ilçe. @return array{0:int,1:string} */
function pm_dbox_user_place(): array {
	$uid = get_current_user_id();
	if ( ! $uid ) {
		return array( 0, '' );
	}
	foreach ( array( 'shipping', 'billing' ) as $t ) {
		$country = (string) get_user_meta( $uid, $t . '_country', true );
		$plate   = Provinces::from_state( (string) get_user_meta( $uid, $t . '_state', true ) );
		if ( $plate && ( '' === $country || 'TR' === $country ) ) {
			return array( $plate, Pivomart\Schema::text( (string) get_user_meta( $uid, $t . '_city', true ) ) );
		}
	}
	return array( 0, '' );
}

/** Kalın değişkenli metin: esc_html parçalar + <b>değer</b>. */
function pm_dbox_fill( string $tpl, array $vars ): string {
	$parts = preg_split( '/(\{[a-z_]+\})/', $tpl, -1, PREG_SPLIT_DELIM_CAPTURE );
	$out   = '';
	foreach ( $parts as $p ) {
		$k    = trim( $p, '{}' );
		$out .= ( '{' . $k . '}' === $p && isset( $vars[ $k ] ) ) ? '<b>' . esc_html( (string) $vars[ $k ] ) . '</b>' : esc_html( $p );
	}
	return $out;
}

/** Sayfaya gömülen yapılandırma (istemci hesabı) — küçük: il tablosu + 90 günlük kapalı gün penceresi + metinler. */
function pm_dbox_config( WC_Product $p ): array {
	$num = static fn( string $k ) => max( 0, min( 15, (int) Settings::get( 'product.dbox.' . $k, 0 ) ) );
	$tr  = static fn( string $a, string $b ) => array( $num( $a ), max( $num( $a ), $num( $b ) ) );
	list( $uplate, $udist ) = pm_dbox_user_place();
	$today = gmdate( 'Y-m-d', time() + Delivery::OFFSET - DAY_IN_SECONDS );
	$tx    = array();
	foreach ( array( 'cut', 'ship', 'eta', 'eta_range', 'addr', 'addr_none', 'today', 'tomorrow', 'days', 'months', 'left', 'left_min', 'pick', 'search', 'geo', 'geo_wait', 'geo_err', 'close' ) as $k ) {
		$tx[ $k ] = pm_txt_raw( 'dbox_' . $k );
	}
	$days   = array_map( 'trim', explode( ',', $tx['days'] ) );
	$months = array_map( 'trim', explode( ',', $tx['months'] ) );
	$tx['days']   = 7 === count( $days ) ? $days : explode( ',', (string) pm_texts()['dbox_days']['d'] );
	$tx['months'] = 12 === count( $months ) ? $months : explode( ',', (string) pm_texts()['dbox_months']['d'] );
	return array(
		'lead'   => max( 1, pm_product_lead_days( $p ) ),
		'cut'    => (string) Facts::get( 'kesim_saati' ),
		'ship'   => Settings::get( 'product.dbox.saturday', false ) ? array( 1, 2, 3, 4, 5, 6 ) : array( 1, 2, 3, 4, 5 ),
		'deliv'  => Settings::get( 'product.dbox.deliver_sat', true ) ? array( 1, 2, 3, 4, 5, 6 ) : array( 1, 2, 3, 4, 5 ),
		'closed' => Delivery::window( $today, 90, Delivery::parse_closed( (string) Settings::get( 'product.dbox.closed', '' ) ) ),
		't'      => array( 'same' => $tr( 'same_min', 'same_max' ), 'region' => $tr( 'region_min', 'region_max' ), 'other' => $tr( 'other_min', 'other_max' ), 'far' => $tr( 'far_min', 'far_max' ) ),
		'o'      => pm_dbox_origin(),
		'u'      => $uplate,
		'ud'     => $udist,
		'tx'     => $tx,
		'p'      => array_map( static fn( $x ) => array( $x[0], $x[1], $x[2], $x[3] ), Provinces::LIST ),
	);
}

/** İlk çizim (sunucu saatiyle) — tarayıcı hemen yeniden hesaplar; JS'siz/bot için de anlamlı metin. */
function pm_dbox_lines( array $c, int $plate ): array {
	$est = Delivery::estimate(
		array(
			'now'     => time(),
			'lead'    => $c['lead'],
			'cut'     => $c['cut'],
			'ship'    => $c['ship'],
			'deliv'   => $c['deliv'],
			'closed'  => $c['closed'],
			'transit' => $plate && $c['o'] ? ( $c['t'][ Provinces::transit_class( $c['o'], $plate ) ] ?? null ) : null,
		)
	);
	if ( ! $est ) {
		return array( '', '' );
	}
	$n    = array( 'today' => $c['tx']['today'], 'tomorrow' => $c['tx']['tomorrow'], 'days' => $c['tx']['days'], 'months' => $c['tx']['months'] );
	$gun  = Delivery::day_label( $est['ship'], $est['today'], $n );
	$ship = null !== $est['left'] && '' !== $c['tx']['cut']
		? pm_dbox_fill( $c['tx']['cut'], array( 'sure' => Delivery::left_label( $est['left'], $c['tx']['left'], $c['tx']['left_min'] ), 'gun' => $gun ) )
		: pm_dbox_fill( $c['tx']['ship'], array( 'gun' => $gun ) );
	$eta  = '';
	if ( $est['eta'] ) {
		$one = $est['eta'][0] === $est['eta'][1];
		$eta = pm_dbox_fill( $c['tx'][ $one ? 'eta' : 'eta_range' ], array( 'tarih' => Delivery::range_label( $est['eta'][0], $est['eta'][1], $n ) ) );
	}
	return array( $ship, $eta );
}

function pm_part_delivery_box(): void {
	global $product;
	if ( ! pm_dbox_active( $product ) ) {
		return;
	}
	$c                 = pm_dbox_config( $product );
	list( $ship, $eta ) = pm_dbox_lines( $c, $c['u'] );
	if ( '' === $ship ) {
		return; // Çıkış günü bulunamadı (ayar bozuk) — kutu yok.
	}
	$logo = (int) Settings::get( 'product.dbox.logo', 0 );
	$img  = $logo ? wp_get_attachment_image( $logo, 'medium', false, array( 'class' => 'pm-dbox__logo', 'alt' => (string) Settings::get( 'product.dbox.carrier', '' ), 'loading' => false, 'decoding' => 'async' ) ) : '';
	$addr = '';
	if ( $c['u'] && '' !== $c['tx']['addr'] ) {
		$addr = pm_dbox_fill( $c['tx']['addr'], array( 'adres' => ( '' !== $c['ud'] ? $c['ud'] . ', ' : '' ) . Provinces::name( $c['u'] ) ) );
	} elseif ( ! $c['u'] ) {
		$addr = esc_html( $c['tx']['addr_none'] );
	}
	echo '<div class="pm-dbox" data-pm-c="dbox" data-pm-eager>';
	echo '<div class="pm-dbox__r pm-dbox__ship">' . ( $img ? '<span class="pm-dbox__lg">' . $img . '</span>' : pm_icon( 'truck-delivery' ) ) . '<span class="pm-dbox__t">' . $ship . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı (pm_dbox_fill, wp_get_attachment_image).
	echo '<div class="pm-dbox__r pm-dbox__eta"' . ( '' === $eta ? ' hidden' : '' ) . '>' . pm_icon( 'calendar' ) . '<span class="pm-dbox__t">' . $eta . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	if ( $c['o'] ) {
		echo '<button type="button" class="pm-dbox__r pm-dbox__addr" aria-expanded="false" aria-controls="pm-dbox-p"' . ( '' === $addr ? ' hidden' : '' ) . '>' . pm_icon( 'map-pin' ) . '<span class="pm-dbox__t">' . $addr . '</span>' . pm_icon( 'chevron-right' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
		// Adres seçimi açılır pencerede (dialog); il listesi yalnız ilk açılışta DOM'a basılır.
		echo '<dialog class="pm-dbox__p" id="pm-dbox-p"></dialog>';
	}
	echo '<script type="application/json" class="pm-dbox__d">' . wp_json_encode( $c, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE ) . '</script>'; // phpcs:ignore WordPress.Security.EscapeOutput -- JSON_HEX_* ile güvenli.
	echo '</div>';
}
