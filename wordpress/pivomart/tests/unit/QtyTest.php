<?php
use Pivomart\Qty;

function test_qty_cap_min() {
	t_eq( 12, Qty::cap_min( 24, 12, false ), 'stok en az adetten küçük → stok kadar' );
	t_eq( 24, Qty::cap_min( 24, 40, false ), 'stok yeterli → kural aynen' );
	t_eq( 24, Qty::cap_min( 24, 24, false ) );
	t_eq( 24, Qty::cap_min( 24, null, false ), 'stok takipsiz → kural aynen' );
	t_eq( 24, Qty::cap_min( 24, 5, true ), 'ön sipariş açık → kural aynen' );
	t_eq( 24, Qty::cap_min( 24, 0, false ), 'stok yok → kural aynen (zaten satılamaz)' );
	t_eq( 1, Qty::cap_min( 1, 0, false ) );
	t_eq( 6, Qty::cap_min( 6, 1000, false ) );
}

function test_qty_pack_label() {
	$cases = array( 10 => "10'lu", 12 => "12'li", 6 => "6'lı", 5 => "5'li", 3 => "3'lü", 24 => "24'lü", 30 => "30'lu", 4 => "4'lü", 20 => "20'li", 50 => "50'li", 9 => "9'lu", 40 => "40'lı", 60 => "60'lı", 90 => "90'lı", 100 => "100'lü", 1000 => "1000'li", 2 => "2'li", 7 => "7'li", 8 => "8'li", 1 => "1'li", 36 => "36'lı", 48 => "48'li", 144 => "144'lü", 250 => "250'li", 500 => "500'lü" );
	foreach ( $cases as $n => $exp ) {
		t_eq( $exp, Qty::pack_label( $n ), (string) $n );
	}
}
