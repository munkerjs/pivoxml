<?php
use Pivomart\Tokens;
use Pivomart\Settings;

function test_tokens_css() {
	$d   = Settings::defaults()['tokens'];
	$css = Tokens::css( array( 'primary' => '#DF352E', 'radius' => 99, 'font' => 'Inter' ), $d );
	t_true( str_starts_with( $css, ':root{--pm-primary:#df352e;--pm-primary-rgb:223 53 46;' ), 'birincil renk' );
	t_true( str_contains( $css, '--pm-radius:32px' ), 'yarıçap sınırlanır' );
	t_true( str_contains( $css, '--pm-font:"Inter",system-ui' ), 'font' );
}

function test_tokens_enjeksiyon() {
	$d   = Settings::defaults()['tokens'];
	$css = Tokens::css( array( 'primary' => 'red;}body{display:none', 'font' => '"};x{' ), $d );
	t_true( str_contains( $css, '--pm-primary:' . $d['primary'] ), 'geçersiz renk → varsayılan' );
	t_true( ! str_contains( $css, 'display:none' ) && ! str_contains( $css, 'x{' ), 'enjeksiyon yok' );
}

function test_settings_merge() {
	t_eq( array( 'a' => array( 'b' => 1, 'c' => 2 ), 'l' => array( 9 ) ), Settings::merge( array( 'a' => array( 'b' => 0, 'c' => 2 ), 'l' => array( 1, 2 ) ), array( 'a' => array( 'b' => 1 ), 'l' => array( 9 ) ) ) );
	Settings::set( Settings::merge( Settings::defaults(), array( 'card' => array( 'variant' => 'minimal' ) ) ) );
	t_eq( 'minimal', Settings::get( 'card.variant' ) );
	t_eq( 24, Settings::get( 'archive.per_page' ) );
	t_eq( 'x', Settings::get( 'yok.yol', 'x' ) );
	Settings::set( null );
}
