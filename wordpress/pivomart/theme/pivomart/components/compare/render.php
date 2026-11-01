<?php
/**
 * Karşılaştırma çekmecesi iskeleti — liste istemcide (localStorage kimlikleri → pivomart/v1/products?format=rows).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

Render::variant(
	$component,
	$variant,
	array(
		'api'  => rest_url( 'pivomart/v1/products' ),
		'page' => pm_compare_url(),
		'max'  => pm_compare_max(),
	)
);
