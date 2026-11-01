<?php
use Pivomart\Pricing;
use Pivomart\Alternatives;
use Pivomart\Cutoff;

function test_pricing_lowest_30d() {
	$d   = 86400;
	$now = 100 * $d;
	$h   = array(
		array( 'price' => 120.0, 'ts' => 10 * $d ),
		array( 'price' => 90.0, 'ts' => 60 * $d ),   // 40 gün önce başladı, 75. güne kadar geçerli → pencere içinde
		array( 'price' => 110.0, 'ts' => 75 * $d ),
		array( 'price' => 100.0, 'ts' => 95 * $d ),
	);
	t_eq( 90.0, Pricing::lowest_30d( $h, 100.0, $now ), '30 gün içinde geçerli olan en düşük' );
	$h2 = array( array( 'price' => 50.0, 'ts' => 10 * $d ), array( 'price' => 100.0, 'ts' => 60 * $d ) );
	t_eq( 100.0, Pricing::lowest_30d( $h2, 100.0, $now ), '50 TL, 30 günden önce bitti → sayılmaz' );
	t_eq( 80.0, Pricing::lowest_30d( array(), 80.0, $now ), 'geçmiş yoksa şimdiki' );
}

function test_pricing_dropped() {
	$d   = 86400;
	$now = 100 * $d;
	t_true( Pricing::dropped( array( array( 'price' => 120.0, 'ts' => 80 * $d ), array( 'price' => 100.0, 'ts' => 95 * $d ) ), 100.0, $now ) );
	t_true( ! Pricing::dropped( array( array( 'price' => 100.0, 'ts' => 80 * $d ) ), 100.0, $now ), 'değişmedi' );
	t_true( ! Pricing::dropped( array( array( 'price' => 120.0, 'ts' => 10 * $d ), array( 'price' => 100.0, 'ts' => 20 * $d ) ), 100.0, $now ), 'düşüş 30 günden eski' );
	t_true( ! Pricing::dropped( array( array( 'price' => 120.0, 'ts' => 80 * $d ), array( 'price' => 119.9, 'ts' => 95 * $d ) ), 119.9, $now ), '%1 altı düşüş sayılmaz' );
	t_true( ! Pricing::dropped( array( array( 'price' => 100.0, 'ts' => 50 * $d ), array( 'price' => 120.0, 'ts' => 90 * $d ), array( 'price' => 100.0, 'ts' => 91 * $d ) ), 100.0, $now ), 'kısa zam sonrası eski fiyata dönüş düşüş değil' );
}

function test_alternatives_merge() {
	t_eq( array( 5, 7, 2, 9, 3 ), Alternatives::merge( array( 5, 7 ), array( 7, 2, 1 ), array( 9, 3 ), 1, 6 ) );
	t_eq( array( 1, 2 ), Alternatives::merge( array( 1, 2, 3 ), array(), array(), 0, 2 ), 'limit' );
}

function test_cutoff() {
	$tz = new DateTimeZone( 'Europe/Istanbul' );
	$wed10 = ( new DateTimeImmutable( '2026-10-28 10:00:00', $tz ) )->getTimestamp();
	t_eq( 5 * 3600, Cutoff::remaining( '15:00', $wed10 ), 'Çarşamba 10:00 → 5 saat' );
	$wed16 = ( new DateTimeImmutable( '2026-10-28 16:00:00', $tz ) )->getTimestamp();
	t_eq( null, Cutoff::remaining( '15:00', $wed16 ), 'saat geçti' );
	$sat = ( new DateTimeImmutable( '2026-10-31 10:00:00', $tz ) )->getTimestamp();
	t_eq( null, Cutoff::remaining( '15:00', $sat ), 'Cumartesi' );
	t_eq( null, Cutoff::remaining( '25:99', $wed10 ), 'geçersiz saat' );
}

function test_pricing_prior_lowest_30d() {
	$d   = 86400;
	$now = 100 * $d;
	$h   = array(
		array( 'price' => 130.0, 'ts' => 50 * $d ),
		array( 'price' => 120.0, 'ts' => 80 * $d ),  // indirimden önceki 30 günde geçerli
		array( 'price' => 100.0, 'ts' => 95 * $d ),  // indirim (şimdiki fiyat) 95. günde başladı
	);
	t_eq( 120.0, Pricing::prior_lowest_30d( $h, 100.0, $now ), 'indirim başlamadan önceki 30 günün en düşüğü' );
	t_eq( null, Pricing::prior_lowest_30d( array( array( 'price' => 100.0, 'ts' => 95 * $d ) ), 100.0, $now ), 'öncesi bilinmiyorsa gösterme' );
	$h2 = array( array( 'price' => 90.0, 'ts' => 10 * $d ), array( 'price' => 100.0, 'ts' => 95 * $d ) );
	t_eq( 90.0, Pricing::prior_lowest_30d( $h2, 100.0, $now ), '90 TL, indirimden önceki 30 güne kadar geçerliydi' );
}

function test_pricing_turkce_ekler() {
	t_eq( array( 'den', 'ye' ), Pricing::suffixes( 'TL' ) );
	t_eq( array( 'dan', 'ya' ), Pricing::suffixes( '&#8378;' ), '₺ = lira' );
	t_eq( array( 'dan', 'a' ), Pricing::suffixes( '$' ) );
	t_eq( array( 'dan', 'ya' ), Pricing::suffixes( '€' ) );
}
