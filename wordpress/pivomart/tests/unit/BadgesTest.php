<?php
use Pivomart\Badges;

function pm_badge_p( array $o = array() ) {
	return array_merge( array( 'on_sale' => false, 'regular' => 100.0, 'price' => 100.0, 'created_ts' => 0, 'now_ts' => 100 * 86400, 'stock_status' => 'instock', 'stock_qty' => null, 'free_shipping_flag' => false, 'price_dropped_30d' => false, 'best_seller' => false ), $o );
}
function pm_badge_cfg( array $o = array() ) {
	return array_merge( array( 'new_days' => 30, 'low_stock' => 5, 'free_min' => 2500.0 ), $o );
}

function test_badges_indirim_yuzdesi() {
	$b = Badges::for( pm_badge_p( array( 'on_sale' => true, 'regular' => 200.0, 'price' => 150.0 ) ), pm_badge_cfg() );
	t_eq( array( 'type' => 'sale', 'label' => '%25' ), $b[0] );
	t_eq( array(), Badges::for( pm_badge_p( array( 'on_sale' => true, 'regular' => 0.0, 'price' => 10.0 ) ), pm_badge_cfg() ), 'normal fiyat 0 → yüzde yok' );
}

function test_badges_yeni_siniri() {
	$day = 86400;
	t_eq( 'new', Badges::for( pm_badge_p( array( 'created_ts' => 80 * $day ) ), pm_badge_cfg() )[0]['type'] ?? null, '20 gün önce → yeni' );
	t_eq( array(), Badges::for( pm_badge_p( array( 'created_ts' => 50 * $day ) ), pm_badge_cfg() ), '50 gün önce → değil' );
}

function test_badges_tukendi_tek() {
	$b = Badges::for( pm_badge_p( array( 'stock_status' => 'outofstock', 'on_sale' => true, 'regular' => 200.0, 'price' => 100.0 ) ), pm_badge_cfg() );
	t_eq( array( array( 'type' => 'out_of_stock', 'label' => 'Tükendi' ) ), $b );
}

function test_badges_ucretsiz_kargo_ve_az_stok() {
	t_eq( 'free_shipping', Badges::for( pm_badge_p( array( 'price' => 3000.0, 'regular' => 3000.0 ) ), pm_badge_cfg() )[0]['type'] );
	t_eq( 'free_shipping', Badges::for( pm_badge_p( array( 'free_shipping_flag' => true ) ), pm_badge_cfg() )[0]['type'], 'PivoXML ürün bazlı' );
	t_eq( array(), Badges::for( pm_badge_p( array( 'price' => 3000.0 ) ), pm_badge_cfg( array( 'free_min' => null ) ) ), 'eşik yoksa rozet yok' );
	t_eq( array( 'type' => 'low_stock', 'label' => 'Son 3 ürün' ), Badges::for( pm_badge_p( array( 'stock_qty' => 3 ) ), pm_badge_cfg() )[0] );
	t_eq( array(), Badges::for( pm_badge_p( array( 'stock_qty' => 0 ) ), pm_badge_cfg() ), '0 stok ama instock (backorder) → az stok rozeti yok' );
}

function test_badges_en_fazla_uc() {
	$b = Badges::for( pm_badge_p( array( 'on_sale' => true, 'regular' => 3000.0, 'price' => 2600.0, 'created_ts' => 99 * 86400, 'best_seller' => true, 'price_dropped_30d' => true, 'stock_qty' => 2 ) ), pm_badge_cfg() );
	t_eq( array( 'sale', 'new', 'free_shipping' ), array_column( $b, 'type' ) );
}

function test_badges_fiyati_dustu_yuzde() {
	$b = Badges::for( pm_badge_p( array( 'price_dropped_30d' => true, 'price_drop_pct' => 8 ) ), pm_badge_cfg() );
	t_eq( array( 'type' => 'price_drop', 'label' => 'Fiyatı düştü %8' ), $b[0] );
	$b = Badges::for( pm_badge_p( array( 'price_dropped_30d' => true ) ), pm_badge_cfg() );
	t_eq( 'Fiyatı düştü', $b[0]['label'], 'yüzde yoksa yer tutucu atılır' );
	$b = Badges::for( pm_badge_p( array( 'price_dropped_30d' => true, 'price_drop_pct' => 8 ) ), pm_badge_cfg( array( 'labels' => array( 'price_drop' => 'İndi' ) ) ) );
	t_eq( 'İndi', $b[0]['label'], 'yer tutucusuz özel metin olduğu gibi' );
}
