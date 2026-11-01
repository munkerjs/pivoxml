<?php
/**
 * Header verisi hazırlanır; işaretleme varyant dosyasında.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Facts;
use Pivomart\Menu;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$search_cats = array();
if ( ! empty( $props['search_cats'] ) && taxonomy_exists( 'product_cat' ) ) {
	$search_cats = Cache::remember(
		'hdr-search-cats-' . Cache::version( 'terms' ),
		DAY_IN_SECONDS,
		static function () {
			$out = array();
			$terms = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => true, 'orderby' => 'name' ) );
			foreach ( is_array( $terms ) ? $terms : array() as $t ) {
				if ( $t instanceof WP_Term && ! in_array( $t->slug, array( 'uncategorized', 'kategorisiz' ), true ) ) {
					$out[] = array( 'slug' => $t->slug, 'name' => $t->name );
				}
			}
			return $out;
		}
	);
}
$wish_page = pm_wishlist_page();
Render::variant(
	$component,
	$variant,
	array(
		'p'           => $props,
		'cats'        => Menu::cut( Menu::get( 'cats' ), 1 ),
		'cats_json'   => Menu::json_url( 'cats' ),
		'main'        => Menu::cut( Menu::get( 'main' ), 2 ),
		'phone'       => ! empty( $props['show_phone'] ) ? Facts::get( 'telefon' ) : null,
		'search_cats' => $search_cats,
		'account_url' => function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : wp_login_url(),
		'wish_url'    => $wish_page ? get_permalink( $wish_page ) : '',
		'logged_in'   => is_user_logged_in(),
		// Masaüstü hesap açılır menüsü: Hesabım sayfasının menüsüyle aynı öğeler (kişiye özel bilgi yok).
		'acc_menu'    => is_user_logged_in() && function_exists( 'wc_get_account_menu_items' ) ? wc_get_account_menu_items() : array(),
		'variant'     => $variant,
	)
);
