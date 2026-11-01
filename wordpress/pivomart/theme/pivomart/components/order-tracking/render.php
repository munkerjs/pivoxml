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
// Mağaza bilgisi (hazırlık günü / kargo firması) yoksa o aşamanın yedek metni.
$steps = array_filter(
	array(
		array( 'icon' => 'circle-check', 'title' => pm_txt( 'cmp_trk_s1_t' ), 'text' => pm_txt( 'cmp_trk_s1_d' ) ),
		array( 'icon' => 'package', 'title' => pm_txt( 'cmp_trk_s2_t' ), 'text' => pm_txt( null !== Facts::text( '{hazirlik_gunu}' ) ? 'cmp_trk_s2_d' : 'cmp_trk_s2_d_fb' ) ),
		array( 'icon' => 'truck', 'title' => pm_txt( 'cmp_trk_s3_t' ), 'text' => pm_txt( null !== Facts::text( '{kargo_firmasi}' ) ? 'cmp_trk_s3_d' : 'cmp_trk_s3_d_fb' ) ),
		array( 'icon' => 'home', 'title' => pm_txt( 'cmp_trk_s4_t' ), 'text' => pm_txt( 'cmp_trk_s4_d' ) ),
	),
	static fn( $s ) => '' !== $s['title'] || '' !== $s['text']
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
