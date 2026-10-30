<?php
/**
 * Sepet çekmecesi iskeleti — içerik istemcide pm_mini_cart verisinden kurulur (önbellek dostu, kişisel veri HTML'de yok).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

Render::variant(
	$component,
	$variant,
	array(
		'cart_url'     => wc_get_cart_url(),
		'checkout_url' => wc_get_checkout_url(),
		'shop_url'     => wc_get_page_permalink( 'shop' ),
	)
);
