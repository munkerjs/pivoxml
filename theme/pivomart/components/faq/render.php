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
// schema.org FAQPage (Google, Bing ve yapay zekâ aramaları): yanıtta Google'ın izin verdiği etiketler kalır; </script> kaçışlı.
if ( $props['schema'] ) {
	$allowed = array( 'p' => array(), 'br' => array(), 'ul' => array(), 'ol' => array(), 'li' => array(), 'a' => array( 'href' => true ), 'strong' => array(), 'b' => array(), 'em' => array(), 'i' => array(), 'h3' => array(), 'h4' => array() );
	$ld      = array(
		'@context'   => 'https://schema.org',
		'@type'      => 'FAQPage',
		'mainEntity' => array_map(
			static fn( $it ) => array(
				'@type'          => 'Question',
				'name'           => wp_strip_all_tags( $it['q'] ),
				'acceptedAnswer' => array( '@type' => 'Answer', 'text' => trim( wp_kses( wpautop( $it['a'] ), $allowed ) ) ),
			),
			$items
		),
	);
	echo '<script type="application/ld+json">' . wp_json_encode( $ld, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . '</script>'; // phpcs:ignore WordPress.Security.EscapeOutput -- JSON_HEX_TAG ile kaçışlı.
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
