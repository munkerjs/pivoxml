<?php
/**
 * SSS: yanıtlar Mağaza bilgileriyle doldurulur (kargo eşiği vb. değişince burada da değişir).
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$cats  = array();
$items = array();
foreach ( (array) $props['items'] as $it ) {
	$q = Facts::text( (string) ( $it['q'] ?? '' ) );
	$a = Facts::text( (string) ( $it['a'] ?? '' ) );
	if ( ! $q || ! $a ) {
		continue; // Bilgisi eksik yanıt uydurulmaz.
	}
	$cat = trim( (string) ( $it['cat'] ?? '' ) );
	$key = $cat ? sanitize_title( $cat ) : '';
	if ( $cat && ! isset( $cats[ $key ] ) ) {
		$cats[ $key ] = $cat;
	}
	$items[] = array( 'cat' => $key, 'q' => $q, 'a' => $a );
}
if ( ! $items ) {
	return;
}
Render::variant(
	$component,
	$variant,
	array(
		'p'     => $props,
		'cats'  => $cats,
		'items' => $items,
		'tel'   => (string) Facts::get( 'telefon' ),
		'wa'    => preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) ),
		'mail'  => (string) Facts::get( 'eposta' ),
		'hours' => (string) Facts::get( 'calisma_saatleri' ),
		'uid'   => 'pm-faq-' . substr( md5( wp_json_encode( $items ) ), 0, 6 ),
	)
);
