<?php
/**
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

if ( ! $props['image'] && ! $props['title'] ) {
	return;
}
Render::variant( $component, $variant, array( 'p' => $props, 'variant' => $variant ) );
