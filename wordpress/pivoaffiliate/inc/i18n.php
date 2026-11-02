<?php
/**
 * Dil: site dili Mağaza Kurucu'da seçilir. Pivomart'ın sitede görünen metinleri tek kayıttan gelir (pm_texts(), varsayılan
 * TR); burada `pm_texts` filtresiyle (1) alt temanın kendi anahtarları eklenir, (2) seçili dil paketiyle varsayılanlar
 * değiştirilir. Yönetici panelden yazdığı metin (texts.<anahtar>) her zaman önceliklidir (Pivomart pm_txt).
 * Paketi olmayan dil → İngilizce paketi (Türkçe bir sitede kalan anahtarlar Pivomart'ın TR varsayılanıdır).
 * Diğer diller: Mağaza Kurucu metin kaydını AI ile çevirip texts.* olarak yazar.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Alt temanın kendi metin anahtarları (panelde "Affiliate" grubu). 'd' dil paketinden doldurulur. */
function pa_text_keys(): array {
	return array(
		'pa_buy'         => 'Ürün sayfasındaki ana buton',
		'pa_buy_note'    => 'Butonun altındaki not',
		'pa_card_buy'    => 'Ürün kartı / liste butonu',
		'pa_sticky_buy'  => 'Mobil alt çubuk butonu',
		'pa_disclosure'  => 'Ortaklık açıklaması (Amazon zorunlu)',
		'pa_updated'     => 'Son güncelleme satırı ({tarih})',
		'pa_best_for'    => '"Kimler için" başlığı',
		'pa_highlights'  => 'Öne çıkanlar başlığı',
		'pa_pros'        => 'Artılar başlığı',
		'pa_cons'        => 'Eksiler başlığı',
		'pa_review'      => 'İnceleme başlığı',
		'pa_toc'         => 'İçindekiler başlığı',
		'pa_specs'       => 'Teknik özellikler başlığı',
		'pa_videos'      => 'Videolar başlığı',
		'pa_watch_on'    => 'Akış videosu bağlantısı',
		'pa_faq'         => 'SSS başlığı',
		'pa_tone_positive' => 'Öne çıkan: olumlu etiketi',
		'pa_tone_mixed'    => 'Öne çıkan: karışık etiketi',
		'pa_tone_negative' => 'Öne çıkan: olumsuz etiketi',
		'pa_unavailable'   => 'Ürün Amazon\'da şu an satışta değilken gösterilen not',
	);
}

/** Etkin dil kodu (iki harf). Ayar "auto" ise WordPress dili. */
function pa_lang(): string {
	$set = class_exists( '\Pivomart\Settings' ) ? (string) \Pivomart\Settings::get( 'pa.lang', 'auto' ) : 'auto';
	$code = ( '' === $set || 'auto' === $set ) ? substr( (string) ( function_exists( 'get_locale' ) ? get_locale() : 'tr_TR' ), 0, 2 ) : $set;
	return strtolower( preg_replace( '/[^a-z]/i', '', $code ) ?: 'tr' );
}

/** lang/<kod>.php → [anahtar => metin]; yoksa []. */
function pa_lang_pack( string $code ): array {
	$f = dirname( __DIR__ ) . '/lang/' . preg_replace( '/[^a-z]/', '', $code ) . '.php';
	if ( ! is_file( $f ) ) {
		return array();
	}
	$p = include $f;
	return is_array( $p ) ? $p : array();
}

/**
 * Saf birleştirme (birim testli): kayıt + alt tema anahtarları; varsayılan = paket ?? yedek paket ?? mevcut.
 * Türkçe sitede yedek paket boştur (Pivomart TR varsayılanları kalır); diğer dillerde yedek İngilizce.
 */
function pa_merge_texts( array $registry, array $own_keys, array $pack, array $fallback ): array {
	foreach ( $own_keys as $k => $label ) {
		if ( ! isset( $registry[ $k ] ) ) {
			$registry[ $k ] = array( 'g' => 'Affiliate', 'l' => $label, 'd' => '' );
		}
	}
	foreach ( $registry as $k => $def ) {
		$t = $pack[ $k ] ?? $fallback[ $k ] ?? null;
		if ( is_string( $t ) ) {
			$registry[ $k ]['d'] = $t;
		}
	}
	return $registry;
}

if ( function_exists( 'add_filter' ) ) {
	add_filter(
		'pm_texts',
		static function ( array $all ): array {
			$lang = pa_lang();
			$pack = pa_lang_pack( $lang );
			if ( 'tr' === $lang ) {
				return pa_merge_texts( $all, pa_text_keys(), $pack, array() );
			}
			return pa_merge_texts( $all, pa_text_keys(), $pack, 'en' === $lang ? array() : pa_lang_pack( 'en' ) );
		}
	);
}
