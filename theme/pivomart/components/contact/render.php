<?php
/**
 * İletişim: tüm değerler Mağaza bilgilerinden (Pivomart → Mağaza bilgileri). Boş bilgi kartı gösterilmez.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Maps;
use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

$tel   = (string) Facts::get( 'telefon' );
$wa    = preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) );
$mail  = (string) Facts::get( 'eposta' );
$addr  = (string) Facts::get( 'adres' );
$hours = (string) Facts::get( 'calisma_saatleri' );
$cards = array();
if ( $tel ) {
	$cards[] = array( 'icon' => 'phone', 'label' => pm_txt( 'cmp_ct_tel' ), 'value' => $tel, 'url' => 'tel:' . preg_replace( '/[^0-9+]/', '', $tel ), 'sub' => $hours );
}
if ( $wa ) {
	$cards[] = array( 'icon' => 'brand-whatsapp', 'label' => pm_txt( 'cmp_ct_wa' ), 'value' => 12 === strlen( $wa ) && 0 === strpos( $wa, '90' ) ? vsprintf( '+90 %s %s %s %s', array( substr( $wa, 2, 3 ), substr( $wa, 5, 3 ), substr( $wa, 8, 2 ), substr( $wa, 10, 2 ) ) ) : '+' . $wa, 'url' => 'https://wa.me/' . $wa, 'sub' => pm_txt( 'cmp_ct_wa_sub' ) );
}
if ( $mail && is_email( $mail ) ) {
	$cards[] = array( 'icon' => 'mail', 'label' => pm_txt( 'cmp_ct_mail' ), 'value' => $mail, 'url' => 'mailto:' . $mail, 'sub' => '' );
}
// Harita: Pivomart → sayfa düzeni → İletişim bileşeni (adres / arama metni / koordinat / Google Haritalar bağlantısı).
$map = $props['map'] ? Maps::build( (string) $props['map_mode'], $addr, (string) $props['map_query'], (string) $props['map_coords'], (string) $props['map_link'], (int) $props['map_zoom'] ) : null;
if ( $addr ) {
	$cards[] = array( 'icon' => 'map-pin', 'label' => pm_txt( 'cmp_ct_addr' ), 'value' => $addr, 'url' => $map ? $map['open'] : 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode( $addr ), 'sub' => pm_txt( 'cmp_ct_addr_sub' ) );
}

// Yalnız tek bir kısa kod kabul edilir (yönetici alanı; yine de serbest HTML çalıştırılmaz).
$form = trim( (string) $props['form'] );
$form = preg_match( '/^\[([a-z0-9_]+)[^\[\]]*\]$/', $form, $m ) && shortcode_exists( $m[1] ) ? do_shortcode( $form ) : '';

Render::variant(
	$component,
	$variant,
	array(
		'p'      => $props,
		'cards'  => $cards,
		'addr'   => $addr,
		'map'    => $map,
		'unvan'  => (string) Facts::get( 'unvan' ),
		'mersis' => (string) Facts::get( 'mersis' ),
		'vergi'  => (string) Facts::get( 'vergi' ),
		'form'   => $form,
		'social' => (array) Settings::get( 'footer.props.social', array() ),
	)
);
