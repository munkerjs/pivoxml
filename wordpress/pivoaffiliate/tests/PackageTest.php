<?php
function test_package_ok() {
	$r = pa_package_normalize(
		array(
			'settings' => array( 'home.layout' => 'grid', 'texts.pa_buy' => 'Al' ),
			'menus'    => array(
				'primary' => array( array( 'type' => 'cat', 'slug' => 'mutfak' ), array( 'type' => 'blog', 'title' => 'Blog' ) ),
				'footer'  => array( array( 'type' => 'page', 'slug' => 'gizlilik-politikasi' ), array( 'type' => 'custom', 'title' => 'X', 'url' => 'https://x.com' ) ),
			),
			'front'    => array( 'home' => array( 'slug' => 'Ana Sayfa', 'title' => 'Ana sayfa' ), 'blog' => array( 'slug' => 'blog', 'title' => 'Blog' ) ),
		),
		array( 'pa_buy' )
	);
	t_eq( true, $r['ok'], implode( '; ', $r['errors'] ) );
	t_eq( array( 'home.layout' => 'grid', 'texts.pa_buy' => 'Al' ), $r['settings'] );
	t_eq( array( 'type' => 'cat', 'slug' => 'mutfak', 'title' => '' ), $r['menus']['primary'][0] );
	t_eq( 'ana-sayfa', $r['front']['home']['slug'] );
}

function test_package_errors() {
	$r = pa_package_normalize(
		array(
			'settings' => array( 'tokens.primary' => 'mavi', 'nope' => 1 ),
			'menus'    => array( 'sidebar' => array(), 'primary' => array( array( 'type' => 'cat' ), array( 'type' => 'custom', 'title' => 'X', 'url' => 'javascript:alert(1)' ), array( 'type' => 'zzz' ) ) ),
			'extra'    => 1,
		),
		array()
	);
	t_eq( false, $r['ok'] );
	t_eq( 7, count( $r['errors'] ), implode( ' | ', $r['errors'] ) );
	t_eq( false, pa_package_normalize( 'x', array() )['ok'] );
	t_eq( true, pa_package_normalize( array(), array() )['ok'], 'boş paket geçerli' );
}
