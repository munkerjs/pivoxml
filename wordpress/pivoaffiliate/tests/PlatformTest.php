<?php
function test_platform_known() {
	$p = pa_platform( '', 'amazon.com.tr', 'https://www.amazon.com.tr/dp/X?tag=a-21' );
	t_eq( array( 'key' => 'amazon', 'name' => 'Amazon', 'dan' => "Amazon'dan", 'da' => "Amazon'da" ), $p );
	t_eq( 'etsy', pa_platform( '', '', 'https://www.etsy.com/listing/1' )['key'], 'bağlantıdan' );
	t_eq( 'ebay', pa_platform( 'ebay', 'amazon.de', '' )['key'], '_pa_platform önce gelir' );
	t_eq( "eBay'den", pa_platform( '', 'ebay.co.uk', '' )['dan'] );
	t_eq( 'amazon', pa_platform( '', '', 'https://amzn.to/abc' )['key'], 'kısa link' );
}

function test_platform_unknown() {
	$p = pa_platform( '', '', 'https://shop.kahvedunyasi.com.tr/urun/1' );
	t_eq( '', $p['key'] );
	t_eq( 'Kahvedunyasi', $p['name'] );
	t_eq( "Kahvedunyasi'den", $p['dan'] );
	t_eq( array( 'key' => '', 'name' => '', 'dan' => '', 'da' => '' ), pa_platform( '', '', 'javascript:alert(1)' ), 'geçersiz adres' );
}

function test_host_label() {
	t_eq( 'example', pa_host_label( 'shop.example.co.uk' ) );
	t_eq( 'amazon', pa_host_label( 'amazon.com.tr' ) );
	t_eq( 'amazon', pa_host_label( 'amazon.de' ) );
	t_eq( 'etsy.com', pa_host( 'https://WWW.Etsy.com/x' ) );
	t_eq( '', pa_host( 'javascript:alert(1)' ) );
}

function test_tr_suffix() {
	t_eq( "Zalando'dan", pa_tr_suffix( 'Zalando', 'dan' ) );
	t_eq( "Walmart'ta", pa_tr_suffix( 'Walmart', 'da' ), 'sert ünsüz' );
	t_eq( "Kaufland'dan", pa_tr_suffix( 'Kaufland', 'dan' ) );
	t_eq( "Otto'dan", pa_tr_suffix( 'Otto', 'dan' ) );
	t_eq( "Wish'ten", pa_tr_suffix( 'Wish', 'dan' ) );
	t_eq( "Gittigidiyor'da", pa_tr_suffix( 'Gittigidiyor', 'da' ) );
	t_eq( "İdefix'te", pa_tr_suffix( 'İdefix', 'da' ), 'İ küçülür' );
}

function test_platform_vars() {
	t_eq( array( 'platform' => 'Etsy', 'platform_dan' => "Etsy'den", 'platform_da' => "Etsy'de" ), pa_platform_vars( pa_platform( 'etsy', '', '' ) ) );
}
