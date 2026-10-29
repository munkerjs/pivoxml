<?php
use Pivomart\Registry;

function test_registry_tarama() {
	$r = Registry::scan( __DIR__ . '/fixtures/components' );
	t_true( isset( $r['components']['ok'] ), 'geçerli bileşen yüklenir' );
	t_true( ! isset( $r['components']['bad'] ), 'bozuk bileşen yüklenmez' );
	t_eq( 1, count( $r['errors'] ) );
	t_eq( 60, $r['components']['ok']['cache']['ttl'] );
	t_eq( array( 'products' ), $r['components']['ok']['cache']['vary'] );
	t_eq( array( 'css' => true, 'js' => false ), $r['components']['ok']['assets'] );
}

function test_registry_manifest_kurallari() {
	t_eq( null, Registry::validate_manifest( array( 'id' => 'A B', 'title' => 'x', 'category' => 'content', 'variants' => array( array( 'id' => 'a' ) ), 'fields' => array() ) ), 'geçersiz id' );
	t_eq( null, Registry::validate_manifest( array( 'id' => 'a', 'title' => 'x', 'category' => 'foo', 'variants' => array( array( 'id' => 'a' ) ), 'fields' => array() ) ), 'geçersiz kategori' );
	t_eq( null, Registry::validate_manifest( array( 'id' => 'a', 'title' => 'x', 'category' => 'content', 'variants' => array(), 'fields' => array() ) ), 'varyantsız' );
	$m = Registry::validate_manifest( array( 'id' => 'a', 'title' => 'x', 'category' => 'content', 'variants' => array( array( 'id' => 'v1', 'title' => 'V' ) ), 'fields' => array() ) );
	t_eq( 0, $m['cache']['ttl'], 'varsayılan ttl 0' );
	t_eq( array( 'v1' ), $m['variant_ids'] );
}

function test_registry_has_variant() {
	Registry::set( Registry::scan( __DIR__ . '/fixtures/components' )['components'] );
	t_true( Registry::has_variant( 'ok', 'b' ) );
	t_true( ! Registry::has_variant( 'ok', 'z' ) );
	t_true( ! Registry::has_variant( 'yok', 'a' ) );
	Registry::set( null );
}
