<?php
function test_settings_paths() {
	$a = array();
	pa_set_path( $a, 'home.layout', 'grid' );
	t_eq( array( 'home' => array( 'layout' => 'grid' ) ), $a );
	t_eq( 'grid', pa_get_path( $a, 'home.layout' ) );
	t_eq( 'x', pa_get_path( $a, 'home.yok', 'x' ) );
}

function test_settings_apply() {
	$keys = array( 'pa_buy' );
	list( $s, $saved, $invalid, $unknown ) = pa_settings_apply(
		pa_settings_defaults(),
		array( 'tokens.primary' => '#ABC', 'home.featured' => '99', 'product.videos' => '0', 'texts.pa_buy' => ' Kup <b>şimdi</b> ', 'texts.yok' => 'x', 'foo.bar' => 1 ),
		$keys
	);
	t_eq( '#aabbcc', $s['tokens']['primary'], 'renk normalize' );
	t_eq( 12, $s['home']['featured'], 'sayı sınırlanır' );
	t_eq( false, $s['product']['videos'], 'toggle' );
	t_eq( 'Kup şimdi', $s['texts']['pa_buy'], 'metin temizlenir' );
	t_eq( array( 'texts.yok', 'foo.bar' ), $unknown );
	t_eq( array(), $invalid );
	t_eq( 4, count( $saved ) );
	list( $s2 ) = pa_settings_apply( $s, array( 'texts.pa_buy' => '' ), $keys );
	t_eq( false, isset( $s2['texts']['pa_buy'] ), 'boş metin = varsayılana dön' );
}

function test_settings_invalid() {
	list( , $saved, $invalid ) = pa_settings_apply( pa_settings_defaults(), array( 'tokens.accent' => 'kırmızı', 'home.layout' => 'yok', 'home.latest' => 'çok', 'lang' => 'tr' ), array() );
	t_eq( array( 'tokens.accent', 'home.layout', 'home.latest' ), $invalid, 'dolu ama geçersiz renk/seçim/sayı reddedilir' );
	t_eq( array( 'lang' ), $saved );
}

function test_settings_merge() {
	$m = pa_settings_merge( pa_settings_defaults(), array( 'home' => array( 'layout' => 'grid' ), 'texts' => array( 'a' => 'b' ) ) );
	t_eq( 'grid', $m['home']['layout'] );
	t_eq( 8, $m['home']['latest'], 'eksik anahtar varsayılandan' );
	t_eq( array( 'a' => 'b' ), $m['texts'] );
	t_eq( pa_settings_defaults(), pa_settings_merge( pa_settings_defaults(), 'bozuk' ) );
}

function test_schema_defaults_cover_fields() {
	$d = pa_settings_defaults();
	foreach ( pa_settings_fields() as $path => $f ) {
		t_eq( true, null !== pa_get_path( $d, $path ), "varsayılan var: $path" );
		list( $ok ) = pa_sanitize_field( $f, pa_get_path( $d, $path ) );
		t_eq( true, $ok, "varsayılan geçerli: $path" );
	}
}

function test_tokens_css() {
	$css = pa_tokens_css( array( 'primary' => '#ff0000', 'accent' => 'bozuk', 'radius' => 99, 'font' => 'system' ) );
	t_eq( true, str_contains( $css, '--pa-primary:#ff0000;--pa-primary-rgb:255 0 0' ) );
	t_eq( true, str_contains( $css, '--pa-accent:#df352e' ), 'geçersiz renk varsayılana' );
	t_eq( true, str_contains( $css, '--pa-radius:24px' ), 'yarıçap sınırı' );
	t_eq( false, str_contains( $css, 'Inter' ), 'sistem yazı tipi' );
	t_eq( false, str_contains( pa_tokens_css( array( 'primary' => '#000;}body{x' ) ), '}body' ), 'CSS enjeksiyonu yok' );
}
