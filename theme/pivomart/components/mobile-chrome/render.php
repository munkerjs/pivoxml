<?php
/**
 * Mobil kabuk.
 *
 * @package Pivomart
 */

use Pivomart\Menu;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$wish_page = pm_wishlist_page();
Render::variant(
	$component,
	$variant,
	array(
		'p'           => $props,
		'cats_json'   => Menu::json_url( 'cats' ),
		'menu'        => Menu::cut( Menu::get( has_nav_menu( 'mobile' ) ? 'mobile' : 'main' ), 2 ),
		'account_url' => function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : wp_login_url(),
		'wish_url'    => $wish_page ? get_permalink( $wish_page ) : '',
		'cart_url'    => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '#',
		'promo'       => (array) \Pivomart\Settings::get( 'header.props.promo', array() ),
		'hb'          => (string) ( $ctx['hb'] ?? '' ), // Header oluşturucu: mobil üst çubuk.
	)
);
