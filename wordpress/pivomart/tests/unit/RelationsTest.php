<?php
use Pivomart\Relations;

function test_relations_parse_json_and_limits() {
	$raw = json_encode( array(
		array( 'key' => 'Etiketler!', 'label' => 'Uyumlu etiketler', 'reverse_label' => 'Uyumlu makineler', 'skus' => array( '18444', ' 18444 ', '', 'A<b>' ), 'ids' => array( 5, '7', -1, 'x' ), 'source' => 'pivoxml' ),
		array( 'label' => '' ),
		'çöp',
	) );
	$g = Relations::parse( $raw );
	t_eq( 1, count( $g ), 'boş/geçersiz grup atılır' );
	t_eq( 'etiketler', $g[0]['key'] );
	t_eq( array( '18444', 'A' ), $g[0]['skus'], 'SKU temizlenir (etiket atılır), tekrar atılır' );
	t_eq( array( 5, 7 ), $g[0]['ids'] );
	t_eq( 'Uyumlu makineler', $g[0]['reverse_label'] );
	t_eq( 'pivoxml', $g[0]['source'] );
}

function test_relations_parse_defaults() {
	$g = Relations::parse( array( array( 'skus' => array( 'X1' ) ) ) );
	t_eq( 'Uyumlu ürünler', $g[0]['label'], 'varsayılan başlık' );
	t_eq( '', $g[0]['reverse_label'] );
	t_eq( 'g1', $g[0]['key'], 'anahtar yoksa sıra' );
	t_eq( 'pivoxml', $g[0]['source'], 'varsayılan kaynak dış besleme' );
	t_eq( array(), Relations::parse( 'bozuk json' ) );
}

function test_relations_set_manual_keeps_feed_groups() {
	$feed = Relations::parse( array( array( 'key' => 'murekkep', 'label' => 'Uyumlu mürekkepler', 'skus' => array( 'M1' ) ) ) );
	$all  = Relations::with_manual( $feed, array( 9, 10 ), 'Birlikte kullanılır', '' );
	t_eq( 2, count( $all ) );
	t_eq( 'manual', $all[1]['source'] );
	t_eq( array( 9, 10 ), $all[1]['ids'] );
	$none = Relations::with_manual( $all, array(), '', '' );
	t_eq( 1, count( $none ), 'el ile grup boşalınca kalkar, besleme kalır' );
}
