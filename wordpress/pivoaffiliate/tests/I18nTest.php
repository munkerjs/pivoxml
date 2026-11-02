<?php
function test_merge_texts() {
	$reg = array(
		'hdr_skip' => array( 'g' => 'Header', 'l' => 'x', 'd' => 'İçeriğe geç' ),
		'pd_sku'   => array( 'g' => 'Ürün', 'l' => 'y', 'd' => 'Ürün kodu:' ),
	);
	$own = array( 'pa_buy' => 'Ana buton' );
	$r = pa_merge_texts( $reg, $own, array( 'hdr_skip' => 'Zum Inhalt' ), array( 'pa_buy' => 'Buy on Amazon', 'pd_sku' => 'Product code:' ) );
	t_eq( 'Zum Inhalt', $r['hdr_skip']['d'], 'paket önce' );
	t_eq( 'Product code:', $r['pd_sku']['d'], 'pakette yoksa yedek' );
	t_eq( 'Buy on Amazon', $r['pa_buy']['d'], 'alt tema anahtarı eklenir + yedekten dolar' );
	t_eq( 'Affiliate', $r['pa_buy']['g'] );
	$tr = pa_merge_texts( $reg, $own, array( 'pa_buy' => 'Amazon\'dan satın al' ), array() );
	t_eq( 'Ürün kodu:', $tr['pd_sku']['d'], 'TR: yedek yok, Pivomart varsayılanı kalır' );
}

function test_lang_packs_cover_own_keys() {
	foreach ( array( 'tr', 'en' ) as $l ) {
		$p = pa_lang_pack( $l );
		foreach ( array_keys( pa_text_keys() ) as $k ) {
			t_eq( true, isset( $p[ $k ] ) && '' !== $p[ $k ], "$l paketinde $k" );
		}
	}
}

function test_en_pack_keeps_placeholders() {
	$en = pa_lang_pack( 'en' );
	foreach ( array( 'cat_more_info' => array( '{gosterilen}', '{toplam}' ), 'pa_updated' => array( '{tarih}' ), 'hdr_mega_all' => array( '{kategori}' ) ) as $k => $ph ) {
		foreach ( $ph as $p ) {
			t_eq( true, str_contains( $en[ $k ], $p ), "$k içinde $p" );
		}
	}
}
