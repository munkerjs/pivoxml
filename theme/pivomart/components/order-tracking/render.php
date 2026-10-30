<?php
/**
 * Sipariş takip. Sorgulama ve doğrulama WooCommerce'in (ya da seçilen eklentinin) kısa kodunda yapılır;
 * bileşen yalnız düzen + bilgilendirme ekler. Form nonce'u önbellekli sayfada bayatlamasın diye istemcide tazelenir.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$sc   = trim( (string) $props['shortcode'] );
$html = preg_match( '/^\[([a-z0-9_]+)[^\[\]]*\]$/', $sc, $m ) && shortcode_exists( $m[1] ) ? do_shortcode( $sc ) : '';
if ( '' === $html ) {
	return;
}
$steps = array(
	array( 'icon' => 'circle-check', 'title' => 'Sipariş alındı', 'text' => 'Ödemen onaylanınca siparişin hazırlık sırasına girer.' ),
	array( 'icon' => 'package', 'title' => 'Hazırlanıyor', 'text' => (string) ( Facts::text( 'Siparişin {hazirlik_gunu} iş günü içinde paketlenip kargoya verilir.' ) ?? 'Siparişin özenle paketlenir.' ) ),
	array( 'icon' => 'truck', 'title' => 'Kargoda', 'text' => (string) ( Facts::text( '{kargo_firmasi} ile yola çıkar; takip bilgisi e-postana gelir.' ) ?? 'Takip bilgisi e-postana gelir.' ) ),
	array( 'icon' => 'home', 'title' => 'Teslim edildi', 'text' => 'Paketini teslim alırken dış ambalajı kontrol etmeyi unutma.' ),
);
$account = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : '';
Render::variant(
	$component,
	$variant,
	array(
		'p'       => $props,
		'html'    => $html,
		'steps'   => $steps,
		'account' => $account,
		'tel'     => (string) Facts::get( 'telefon' ),
		'wa'      => preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) ),
	)
);
