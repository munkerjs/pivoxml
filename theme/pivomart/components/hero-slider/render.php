<?php
/**
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$slides = array_values( array_filter( $props['slides'], static fn( $s ) => $s['image'] || $s['title'] ) );
if ( ! $slides ) {
	return;
}
Render::variant( $component, $variant, array( 'slides' => $slides, 'p' => $props, 'variant' => $variant ) );
