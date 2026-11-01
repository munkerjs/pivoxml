<?php
use Pivomart\CampaignRules as R;

function pmc_lines() {
	return array(
		array( 'id' => 1, 'qty' => 2, 'unit' => 100.0, 'eligible' => true ),
		array( 'id' => 2, 'qty' => 1, 'unit' => 40.0, 'eligible' => true ),
		array( 'id' => 3, 'qty' => 1, 'unit' => 500.0, 'eligible' => false ),
	);
}

function test_campaign_n_for_m() {
	t_eq( 40.0, R::discount( array( 'type' => 'n_for_m', 'n' => 3, 'm' => 2 ), pmc_lines() ), '3 al 2 öde: en ucuz bedava' );
	$six = array( array( 'id' => 1, 'qty' => 7, 'unit' => 10.0, 'eligible' => true ) );
	t_eq( 20.0, R::discount( array( 'type' => 'n_for_m', 'n' => 3, 'm' => 2 ), $six ), '7 adette 2 tam set → 2 bedava' );
	t_eq( 0.0, R::discount( array( 'type' => 'n_for_m', 'n' => 3, 'm' => 2 ), array( array( 'qty' => 2, 'unit' => 10.0, 'eligible' => true ) ) ), 'set dolmadı' );
}

function test_campaign_threshold_and_percent() {
	t_eq( 50.0, R::discount( array( 'type' => 'amount_off_over', 'min' => 200, 'amount' => 50 ), pmc_lines() ), '240 ≥ 200 → 50 indirim (uygun ürünler)' );
	t_eq( 0.0, R::discount( array( 'type' => 'amount_off_over', 'min' => 300, 'amount' => 50 ), pmc_lines() ), 'uygun tutar 240 < 300' );
	t_eq( 12.0, R::discount( array( 'type' => 'percent_off_cart', 'percent' => 5 ), pmc_lines() ), '%5 × 240' );
	t_eq( 240.0, R::discount( array( 'type' => 'amount_off_over', 'min' => 0, 'amount' => 1000 ), pmc_lines() ), 'indirim tutarı aşamaz' );
}

function test_campaign_gifts_and_schedule() {
	t_true( R::gift_due( array( 'type' => 'buy_x_get_y', 'qty_x' => 3 ), pmc_lines() ), '3 uygun adet' );
	t_true( ! R::gift_due( array( 'type' => 'buy_x_get_y', 'qty_x' => 4 ), pmc_lines() ) );
	t_true( R::gift_due( array( 'type' => 'gift_over', 'min' => 240 ), pmc_lines() ) );
	t_true( ! R::gift_due( array( 'type' => 'gift_over', 'min' => 241 ), pmc_lines() ) );
	t_true( R::is_active( array( 'days' => array( 6, 7 ) ), 1000, 6 ), 'cumartesi' );
	t_true( ! R::is_active( array( 'days' => array( 6, 7 ) ), 1000, 3 ), 'çarşamba değil' );
	t_true( ! R::is_active( array( 'start' => 2000 ), 1000, 1 ), 'başlamadı' );
	t_true( ! R::is_active( array( 'end' => 500 ), 1000, 1 ), 'bitti' );
}
