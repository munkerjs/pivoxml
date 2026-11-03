<?php
function test_lang_code() {
	t_eq( 'tr', pa_lang_code( 'auto', 'tr_TR' ) );
	t_eq( 'de', pa_lang_code( '', 'de_DE' ) );
	t_eq( 'en', pa_lang_code( 'en', 'tr_TR' ) );
	t_eq( 'en', pa_lang_code( 'auto', '' ) );
}

function test_packs_same_keys() {
	$en = pa_lang_pack( 'en' );
	$tr = pa_lang_pack( 'tr' );
	t_eq( true, count( $en ) > 50, 'İngilizce paket dolu' );
	t_eq( array(), array_values( array_diff( array_keys( $en ), array_keys( $tr ) ) ), 'tr eksik anahtar' );
	t_eq( array(), array_values( array_diff( array_keys( $tr ), array_keys( $en ) ) ), 'tr fazla anahtar' );
	t_eq( array_keys( $en ), pa_text_keys() );
}

function test_packs_placeholders() {
	$en = pa_lang_pack( 'en' );
	$tr = pa_lang_pack( 'tr' );
	foreach ( $en as $k => $v ) {
		t_eq( pa_placeholders( $v ), pa_placeholders( (string) ( $tr[ $k ] ?? '' ) ), "yer tutucular: $k" );
		t_eq( true, '' !== trim( (string) ( $tr[ $k ] ?? '' ) ), "tr boş değil: $k" );
	}
	t_eq( true, str_contains( $en['pa_disclosure_amazon'], 'As an Amazon Associate we earn from qualifying purchases' ), 'Amazon zorunlu cümle' );
	t_eq( true, str_contains( $tr['pa_disclosure_amazon'], 'Bir Amazon ortağı olarak uygun alışverişlerden kazanç sağlıyoruz' ) );
}

function test_texts_resolve_and_fill() {
	$r = pa_texts_resolve( array( 'a' => 'Paket' ), array( 'a' => 'Pack', 'b' => 'Bee' ), array( 'b' => 'Elle', 'a' => '  ' ) );
	t_eq( array( 'a' => 'Paket', 'b' => 'Elle' ), $r, 'geçersiz kılma > paket > İngilizce; boş geçersiz kılma sayılmaz' );
	t_eq( "Amazon'dan satın al", pa_fill( '{platform_dan} satın al', array( 'platform_dan' => "Amazon'dan" ) ) );
	t_eq( 'x  y', pa_fill( 'x {yok} y', array() ), 'bilinmeyen yer tutucu silinir' );
	t_eq( array( 'platform', 'tarih' ), pa_placeholders( '{tarih} {platform_da} {platform}' ) );
}
