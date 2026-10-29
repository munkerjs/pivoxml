<?php
/**
 * Arşiv gövdesi. Kanca sırası WooCommerce archive-product.php ile aynıdır.
 *
 * @package Pivomart
 */

use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

Render::variant(
	$component,
	$variant,
	array(
		'variant'    => $variant,
		'filters'    => pm_filters_data(),
		'active'     => pm_active_filters(),
		'quick'      => pm_quick_filters(),
		'quick_on'   => pm_get_param( 'pm_quick' ),
		'pagination' => (string) Settings::get( 'archive.pagination', 'load_more' ),
		'desc_pos'   => (string) Settings::get( 'archive.desc_pos', 'after' ),
	)
);
