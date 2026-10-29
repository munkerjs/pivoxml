<?php
/**
 * Kategoriler en çok ürünü olandan başlayarak; görseli olmayanlar için ilk ürün görseli kullanılır.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$terms = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => (int) $props['parent'], 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => (int) $props['limit'] ) );
if ( ! is_array( $terms ) || ! $terms ) {
	return;
}
$cats = array();
foreach ( $terms as $t ) {
	if ( in_array( $t->slug, array( 'uncategorized', 'kategorisiz' ), true ) ) {
		continue;
	}
	$img = (int) get_term_meta( $t->term_id, 'thumbnail_id', true );
	if ( ! $img ) {
		$pid = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 1, 'fields' => 'ids', 'no_found_rows' => true, 'tax_query' => array( array( 'taxonomy' => 'product_cat', 'terms' => $t->term_id ) ), 'meta_key' => '_thumbnail_id' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		$img = $pid ? (int) get_post_thumbnail_id( $pid[0] ) : 0;
	}
	$cats[] = array( 'name' => $t->name, 'url' => get_term_link( $t ), 'count' => (int) $t->count, 'img' => $img );
}
Render::variant( $component, $variant, array( 'cats' => $cats, 'p' => $props, 'variant' => $variant ) );
