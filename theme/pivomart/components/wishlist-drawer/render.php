<?php
/**
 * Favoriler çekmecesi iskeleti — liste istemcide (localStorage kimlikleri → pivomart/v1/products?format=rows).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$page = get_page_by_path( 'wishlist' );
Render::variant(
	$component,
	$variant,
	array(
		'api'      => rest_url( 'pivomart/v1/products' ),
		'page_url' => $page ? get_permalink( $page ) : '',
		'shop_url' => function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' ),
	)
);
