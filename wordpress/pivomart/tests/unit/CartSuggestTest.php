<?php
use Pivomart\CartSuggest;
use Pivomart\Schema;

function test_cart_suggest_order_featured() {
	// Kalan 100 TL → pencere ≈ 84,7 … 220.
	t_eq( array( 2, 4, 1, 3 ), CartSuggest::order_featured( array( 1 => 20.0, 2 => 120.0, 3 => 500.0, 4 => 90.0 ), 100.0 ), 'kargoyu tamamlayanlar öne, sıra korunur' );
	t_eq( array( 1, 2, 3 ), CartSuggest::order_featured( array( 1 => 20.0, 2 => 120.0, 3 => 500.0 ), null ), 'eşik yoksa mağaza sahibinin sırası' );
	t_eq( array(), CartSuggest::order_featured( array(), 50.0 ) );
	t_true( ! CartSuggest::fits( 50.0, 0.0 ), 'kalan 0 → uygun yok' );
}

function test_cart_suggest_merge() {
	t_eq( array( 5, 7, 9, 3 ), CartSuggest::merge( array( 5, 7, 8 ), array( 7, 9, 3, 4 ), array( 8 ), 4 ), 'sabit önde, tekrar yok, sepettekiler hariç' );
	t_eq( array( 9 ), CartSuggest::merge( array(), array( 9, 0 ), array(), 3 ) );
	t_eq( array(), CartSuggest::merge( array( 1 ), array( 2 ), array(), 0 ) );
}

function test_schema_products_type() {
	$f   = array( array( 'key' => 'v', 'type' => 'products', 'max' => 3 ) );
	$ctx = array( 'product_exists' => fn( $id ) => 99 !== $id );
	t_eq( array( 4, 2, 7 ), Schema::sanitize( $f, array( 'v' => array( 4, '2', 4, -1, 'x', 7, 8 ) ), $ctx )['v'], 'tamsayı, tekrarsız, en çok max' );
	t_eq( array( 5, 6 ), Schema::sanitize( $f, array( 'v' => '5, 6,99' ), $ctx )['v'], 'virgüllü metin; olmayan ürün atılır' );
	t_eq( array( 1, 2 ), Schema::sanitize( $f, array( 'v' => '[1,2]' ), $ctx )['v'], 'JSON metin' );
	t_eq( array(), Schema::sanitize( $f, array(), $ctx )['v'], 'varsayılan boş liste' );
	t_eq( array(), Schema::sanitize( $f, array( 'v' => null ), $ctx )['v'] );
}
