<?php
/**
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$links = array();
foreach ( (array) $props['links'] as $l ) {
	$url = '';
	if ( ! empty( $l['term'] ) ) {
		$t   = get_term( (int) $l['term'], 'product_cat' );
		$url = $t instanceof WP_Term ? (string) get_term_link( $t ) : '';
	}
	$url   = $url ? $url : (string) ( $l['link']['url'] ?? '' );
	$label = trim( (string) ( $l['label'] ?? '' ) );
	if ( $url && $label ) {
		$links[] = array( 'label' => $label, 'url' => $url );
	}
}
if ( ! $links ) {
	return;
}
Render::variant( $component, $variant, array( 'p' => $props, 'links' => $links ) );
