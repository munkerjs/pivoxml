<?php
use Pivomart\Related;

function test_related_tiers() {
	// 10 = Ciltleme Ürünleri (üst), 11 = Ciltleme Makinası (10'un altı), 12 = Laminasyon Makinası (10'un altı).
	$t = Related::tiers( array( 10, 11, 12 ), array( 10 => array(), 11 => array( 10 ), 12 => array( 10 ) ) );
	t_eq( array( 11, 12 ), $t['specific'], 'atası olunan üst kategori özel sayılmaz' );
	t_eq( array( 10 ), $t['broad'] );
	$t = Related::tiers( array( 5 ), array( 5 => array( 1 ) ) );
	t_eq( array( 5 ), $t['specific'], 'tek kategori: üstü atanmamışsa özel' );
	t_eq( array(), $t['broad'] );
	$t = Related::tiers( array( 3, 7 ), array() );
	t_eq( array( 3, 7 ), $t['specific'], 'ilişkisiz kategoriler ikisi de özel' );
}

function test_related_merge() {
	t_eq( array( 4, 5, 1, 2 ), Related::merge( array( 4, 5 ), array( 5, 1, 2, 3 ), 4 ) );
	t_eq( array( 1 ), Related::merge( array(), array( 1, 0 ), 5 ) );
}
