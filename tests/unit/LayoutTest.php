<?php
use Pivomart\Layout;

function test_layout_dogrulama() {
	$has = fn( $c, $v ) => 'banner' === $c && in_array( $v, array( 'overlay', 'minimal' ), true );
	$raw = array( 'schema' => 1, 'sections' => array( array(
		'id'       => 'S 1!',
		'settings' => array( 'container' => 'xx', 'pad' => array( 't' => 'lg' ) ),
		'items'    => array(
			array( 'id' => 'i1', 'c' => 'banner', 'v' => 'overlay', 'p' => array( 'title' => 'A' ), 'span' => array( 'lg' => 30, 'sm' => 0 ), 'rows' => array( 'lg' => 9 ) ),
			array( 'id' => 'i2', 'c' => 'yok', 'v' => 'x' ),
		),
	) ) );
	$l = Layout::validate( $raw, $has );
	t_eq( 1, count( $l['sections'][0]['items'] ), 'bilinmeyen bileşen düşer' );
	$it = $l['sections'][0]['items'][0];
	t_eq( array( 'lg' => 12, 'md' => 12, 'sm' => 1 ), $it['span'], 'span sınırlanır' );
	t_eq( array( 'lg' => 4 ), $it['rows'] );
	t_eq( array( 'title' => 'A' ), $it['p'] );
	t_eq( 'boxed', $l['sections'][0]['settings']['container'], 'geçersiz container → boxed' );
	t_eq( array( 't' => 'lg', 'b' => 'md' ), $l['sections'][0]['settings']['pad'] );
	t_eq( 's1', $l['sections'][0]['id'], 'geçersiz kimlik yeniden üretilir' );
	t_eq( 1, $l['schema'] );
}

function test_layout_bos_ve_bozuk_girdi() {
	$has = fn() => true;
	t_eq( array( 'schema' => 1, 'sections' => array() ), Layout::validate( array(), $has ) );
	t_eq( array( 'schema' => 1, 'sections' => array() ), Layout::validate( array( 'sections' => 'x' ), $has ) );
	$many = array( 'sections' => array_fill( 0, 50, array( 'items' => array() ) ) );
	t_eq( 40, count( Layout::validate( $many, $has )['sections'] ), 'en fazla 40 bölüm' );
}

function test_layout_siniflar() {
	$it = array( 'span' => array( 'lg' => 8, 'md' => 12, 'sm' => 12 ), 'rows' => array( 'lg' => 2 ), 'hide' => array( 'sm' => true ) );
	t_eq( 'pm-i pm-span-lg-8 pm-span-md-12 pm-span-sm-12 pm-rows-lg-2 pm-hide-sm', Layout::item_classes( $it ) );
	$s = array( 'settings' => array( 'container' => 'wide', 'pad' => array( 't' => 'none', 'b' => 'lg' ), 'gap' => 'sm', 'bg' => 'surface2' ) );
	t_eq( 'pm-s pm-s--wide pm-pt-none pm-pb-lg pm-gap-sm pm-bg-surface2', Layout::section_classes( $s ) );
}

function test_layout_bilesen_listesi() {
	$l = array( 'sections' => array( array( 'items' => array( array( 'c' => 'banner' ), array( 'c' => 'hero-slider' ), array( 'c' => 'banner' ) ) ) ) );
	t_eq( array( 'banner', 'hero-slider' ), Layout::components( $l ) );
}
