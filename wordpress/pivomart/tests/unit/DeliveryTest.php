<?php
use Pivomart\Delivery;
use Pivomart\Provinces;

/** Ortak vakalar (JS eşi tests/js/delivery.test.mjs aynı dosyayı okur). */
function pm_dcases(): array {
	static $c = null;
	return $c ??= json_decode( (string) file_get_contents( __DIR__ . '/fixtures/delivery-cases.json' ), true );
}

/** 'YYYY-MM-DD SS:DD' Türkiye saati → unix. */
function pm_tr_ts( string $s ): int {
	[ $d, $t ] = explode( ' ', $s );
	[ $y, $m, $g ] = array_map( 'intval', explode( '-', $d ) );
	[ $h, $i ] = array_map( 'intval', explode( ':', $t ) );
	return gmmktime( $h, $i, 0, $m, $g, $y ) - 10800;
}

function test_delivery_holidays_match_fixture() {
	foreach ( pm_dcases()['holidays'] as $year => $list ) {
		t_eq( $list, Delivery::holidays( (int) $year ), "tatil tablosu $year" );
	}
	t_eq( array( '2029-02-13', '2029-02-14', '2029-02-15', '2029-02-16' ), array_values( array_filter( Delivery::holidays( 2029 ), static fn( $d ) => $d < '2029-03-01' && $d > '2029-01-02' ) ), '2029 Ramazan (Diyanet)' );
	t_true( in_array( '2029-04-27', Delivery::holidays( 2029 ), true ), '2029 Kurban 4. gün 27 Nisan (Diyanet)' );
	t_true( in_array( '2028-05-08', Delivery::holidays( 2028 ), true ), '2028 Kurban 4. gün 8 Mayıs (Diyanet)' );
	t_eq( 8, count( Delivery::holidays( 2031 ) ), 'tablo dışı yıl: yalnız sabit tatiller' );
}

function test_delivery_estimate_cases() {
	$c = pm_dcases();
	foreach ( $c['estimate'] as $k ) {
		$t      = pm_tr_ts( $k['now'] );
		$y      = (int) gmdate( 'Y', $t + 10800 );
		$closed = array_merge( $c['holidays'][ (string) $y ] ?? Delivery::holidays( $y ), $c['holidays'][ (string) ( $y + 1 ) ] ?? Delivery::holidays( $y + 1 ), $k['extra'] ?? array() );
		$got    = Delivery::estimate(
			array(
				'now'     => $t,
				'lead'    => $k['lead'],
				'cut'     => $k['cut'],
				'ship'    => $k['ship'] ?? array( 1, 2, 3, 4, 5 ),
				'deliv'   => $k['deliv'] ?? array( 1, 2, 3, 4, 5, 6 ),
				'closed'  => $closed,
				'transit' => $k['transit'],
			)
		);
		t_eq( $k['expect'], $got, $k['name'] );
	}
}

function test_delivery_labels() {
	$c = pm_dcases();
	foreach ( $c['day_label'] as $k ) {
		t_eq( $k['expect'], Delivery::day_label( $k['s'], $k['today'], $c['names'] ), 'gün ' . $k['s'] );
	}
	foreach ( $c['range_label'] as $k ) {
		t_eq( $k['expect'], Delivery::range_label( $k['a'], $k['b'], $c['names'] ), 'aralık ' . $k['a'] );
	}
	foreach ( $c['left_label'] as $k ) {
		t_eq( $k['expect'], Delivery::left_label( $k['sec'], '{saat} sa {dakika} dk', '{dakika} dk' ), 'kalan ' . $k['sec'] );
	}
}

function test_delivery_parse_closed_and_window() {
	t_eq( array( '2026-11-04', '2026-12-25' ), Delivery::parse_closed( "2026-12-25\n bozuk\n2026-11-04\r\n2026-02-30\n2026-11-04" ), 'geçersiz/tekrar satırlar atılır, sıralı' );
	t_eq( array( '2026-12-31', '2027-01-01' ), Delivery::window( '2026-12-20', 14, array( '2026-12-31' ) ), 'pencere yıl geçişi + ek gün' );
	t_eq( array(), Delivery::window( '2026-11-01', 10 ), 'tatilsiz pencere' );
}

function test_provinces_transit_nearest() {
	$c = pm_dcases();
	foreach ( $c['transit'] as $k ) {
		t_eq( $k['expect'], Provinces::transit_class( $k['from'], $k['to'] ), 'yol ' . $k['from'] . '→' . $k['to'] );
	}
	foreach ( $c['nearest'] as $k ) {
		t_eq( $k['expect'], Provinces::nearest( (float) $k['lat'], (float) $k['lon'] ), 'en yakın ' . $k['lat'] . ',' . $k['lon'] );
	}
	t_eq( 81, count( Provinces::LIST ), '81 il' );
	$per = array_count_values( array_map( static fn( $p ) => $p[1], Provinces::LIST ) );
	ksort( $per );
	t_eq( array( 0 => 11, 1 => 8, 2 => 8, 3 => 13, 4 => 18, 5 => 14, 6 => 9 ), $per, 'bölge başına il sayısı (resmi 7 bölge)' );
}

function test_provinces_find_and_state() {
	t_eq( 34, Provinces::find_in_text( 'Merkez Mah. Atatürk Cad. No:5 Şişli/İSTANBUL' ) );
	t_eq( 35, Provinces::find_in_text( 'Konak, İzmir' ) );
	t_eq( 6, Provinces::find_in_text( 'Kızılay ANKARA' ) );
	t_eq( 34, Provinces::find_in_text( 'Ordu Cad. No 3 Kadıköy İstanbul' ), 'sonda geçen il' );
	t_eq( 16, Provinces::find_in_text( 'Osmangazi / Bursa 16000' ) );
	t_eq( 33, Provinces::find_in_text( 'Yenişehir İçel' ), 'eski ad' );
	t_eq( 0, Provinces::find_in_text( 'adres yok' ) );
	t_eq( 0, Provinces::find_in_text( 'Vantilatör sokak' ), 'kelime içinde il adı sayılmaz' );
	t_eq( 34, Provinces::from_state( 'TR34' ) );
	t_eq( 1, Provinces::from_state( 'tr01' ) );
	t_eq( 0, Provinces::from_state( 'TR82' ) );
	t_eq( 0, Provinces::from_state( 'US-CA' ) );
	t_eq( 'İstanbul', Provinces::name( 34 ) );
}
