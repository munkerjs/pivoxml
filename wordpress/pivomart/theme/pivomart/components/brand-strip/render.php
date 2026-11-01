<?php
/**
 * En çok ürünü olan markalar (logolu olanlar önce).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

if ( ! taxonomy_exists( 'product_brand' ) ) {
	return;
}
$terms = get_terms( array( 'taxonomy' => 'product_brand', 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => 60 ) );
if ( ! is_array( $terms ) || ! $terms ) {
	return;
}
$brands = array();
foreach ( $terms as $t ) {
	$brands[] = array( 'name' => $t->name, 'url' => get_term_link( $t ), 'logo' => (int) get_term_meta( $t->term_id, 'thumbnail_id', true ) );
}
if ( 'logos' === $variant ) {
	usort( $brands, static fn( $a, $b ) => (int) ! $a['logo'] <=> (int) ! $b['logo'] );
}
Render::variant( $component, $variant, array( 'brands' => array_slice( $brands, 0, (int) $props['limit'] ), 'p' => $props, 'variant' => $variant ) );
