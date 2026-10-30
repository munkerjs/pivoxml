<?php
/**
 * Banka hesapları: WooCommerce BACS hesap listesi (woocommerce_bacs_accounts). Banka adı boşsa IBAN'daki banka
 * kodundan bulunur. Logo yerine banka renginde baş harf rozeti (marka görseli kullanılmaz).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$banks = array(
	'00010' => array( 'Ziraat Bankası', '#e30613' ),
	'00012' => array( 'Halkbank', '#005baa' ),
	'00015' => array( 'VakıfBank', '#fdb913' ),
	'00032' => array( 'TEB', '#00a650' ),
	'00046' => array( 'Akbank', '#e2001a' ),
	'00059' => array( 'Şekerbank', '#00843d' ),
	'00062' => array( 'Garanti BBVA', '#00a650' ),
	'00064' => array( 'İş Bankası', '#0a3d91' ),
	'00067' => array( 'Yapı Kredi', '#004990' ),
	'00099' => array( 'ING', '#ff6200' ),
	'00111' => array( 'QNB', '#5c068c' ),
	'00134' => array( 'DenizBank', '#003c71' ),
	'00146' => array( 'Odeabank', '#e5007e' ),
	'00203' => array( 'Albaraka Türk', '#007a4d' ),
	'00205' => array( 'Kuveyt Türk', '#00704a' ),
	'00206' => array( 'Türkiye Finans', '#00a3e0' ),
	'00209' => array( 'Ziraat Katılım', '#e30613' ),
	'00210' => array( 'Vakıf Katılım', '#fdb913' ),
);

$settings = (array) get_option( 'woocommerce_bacs_settings', array() );
$raw      = ! empty( $settings['accounts'] ) ? $settings['accounts'] : get_option( 'woocommerce_bacs_accounts', array() );
$accounts = array();
foreach ( (array) $raw as $a ) {
	$iban = strtoupper( preg_replace( '/\s+/', '', (string) ( $a['iban'] ?? '' ) ) );
	if ( ! preg_match( '/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/', $iban ) ) {
		continue;
	}
	$code = 'TR' === substr( $iban, 0, 2 ) ? substr( $iban, 4, 5 ) : '';
	$name = trim( (string) ( $a['bank_name'] ?? '' ) );
	$known = $banks[ $code ] ?? null;
	$accounts[] = array(
		'bank'   => $name ? $name : ( $known ? $known[0] : pm_txt( 'cmp_bank_default' ) ),
		'color'  => $known ? $known[1] : '',
		'holder' => (string) ( $a['account_name'] ?? '' ),
		'iban'   => $iban,
		'pretty' => trim( chunk_split( $iban, 4, ' ' ) ),
		'no'     => (string) ( $a['account_number'] ?? '' ),
		'branch' => (string) ( $a['sort_code'] ?? '' ),
	);
}
if ( ! $accounts ) {
	return;
}
Render::variant( $component, $variant, array( 'p' => $props, 'accounts' => $accounts ) );
