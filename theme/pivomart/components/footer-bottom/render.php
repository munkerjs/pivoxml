<?php
/**
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;
Render::variant(
	$component,
	$variant,
	array(
		'p'        => $props,
		'unvan'    => (string) ( Facts::get( 'unvan' ) ?: get_bloginfo( 'name' ) ),
		'mersis'   => (string) Facts::get( 'mersis' ),
		'payments' => array_filter( array_map( 'trim', explode( ',', (string) $props['payments'] ) ) ),
		'links'    => array_filter( (array) $props['links'], static fn( $l ) => ! empty( $l['label'] ) && ! empty( $l['link']['url'] ) ),
	)
);
