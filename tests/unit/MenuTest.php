<?php
use Pivomart\Menu;

function pm_menu_items() {
	return array(
		array( 'id' => 1, 'parent' => 0, 'title' => 'Kalem', 'url' => '/k/kalem/', 'order' => 2 ),
		array( 'id' => 2, 'parent' => 0, 'title' => 'Kağıt', 'url' => '/k/kagit/', 'order' => 1 ),
		array( 'id' => 3, 'parent' => 1, 'title' => 'Tükenmez', 'url' => '/k/tukenmez/', 'order' => 3 ),
		array( 'id' => 4, 'parent' => 3, 'title' => 'Mavi', 'url' => '/k/mavi/', 'order' => 4 ),
		array( 'id' => 5, 'parent' => 99, 'title' => 'Yetim', 'url' => '/k/yetim/', 'order' => 5 ),
	);
}

function test_menu_tree() {
	$t = Menu::tree( pm_menu_items() );
	t_eq( array( 'Kağıt', 'Kalem', 'Yetim' ), array_column( $t, 'title' ), 'sıra + yetim köke' );
	t_eq( 'Tükenmez', $t[1]['children'][0]['title'] );
	t_eq( 'Mavi', $t[1]['children'][0]['children'][0]['title'] );
}

function test_menu_cut() {
	$c = Menu::cut( Menu::tree( pm_menu_items() ), 2 );
	t_eq( array(), $c[1]['children'][0]['children'], '3. seviye kesilir' );
	t_eq( true, $c[1]['children'][0]['more'], 'daha fazlası işareti' );
	t_eq( false, $c[0]['more'] );
}

function test_menu_compact() {
	$j = Menu::compact( Menu::tree( pm_menu_items() ) );
	t_eq( array( 't' => 'Kağıt', 'u' => '/k/kagit/' ), $j[0] );
	t_eq( 'Mavi', $j[1]['c'][0]['c'][0]['t'] );
}

function test_menu_skips_untitled() {
	$items   = pm_menu_items();
	$items[] = array( 'id' => 6, 'parent' => 0, 'title' => '  ', 'url' => '', 'order' => 6 );
	$items[] = array( 'id' => 7, 'parent' => 6, 'title' => 'Alt', 'url' => '/k/alt/', 'order' => 7 );
	$t = Menu::tree( $items );
	t_eq( array( 'Kağıt', 'Kalem', 'Yetim', 'Alt' ), array_column( $t, 'title' ), 'adı boş öğe atlanır, çocukları üst seviyeye çıkar' );
}
