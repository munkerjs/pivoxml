<?php
use Pivomart\Assets;

function test_assets_key() {
	t_eq( Assets::key( array( 'b', 'a' ), '1.0' ), Assets::key( array( 'a', 'b' ), '1.0' ), 'sıradan bağımsız' );
	t_true( Assets::key( array( 'a' ), '1.0' ) !== Assets::key( array( 'a' ), '1.1' ), 'sürüm değişince değişir' );
	t_eq( 16, strlen( Assets::key( array( 'a' ), '1' ) ) );
	t_true( (bool) preg_match( '/^[0-9a-f]{16}$/', Assets::key( array( 'a' ), '1' ) ), 'yalnız hex' );
}

function test_assets_concat() {
	$d = sys_get_temp_dir() . '/pm-assets-test';
	@mkdir( $d );
	file_put_contents( "$d/a.css", 'a{}' );
	file_put_contents( "$d/b.css", 'b{}' );
	t_eq( "a{}\nb{}", Assets::concat( array( "$d/a.css", "$d/yok.css", "$d/b.css" ) ) );
}
