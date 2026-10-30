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
