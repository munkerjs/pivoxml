<?php
/**
 * Kategoriler: panelden elle seçilenler (ikon/ad ile) ya da otomatik olarak en çok ürünü olandan başlayarak.
 * Görsel önceliği (CategoryShowcase::image): öğenin görseli > "görsel için ürün"ün fotoğrafı > kategori görseli > ilk ürün.
 * Hiç görsel bulunamayan kategori gösterilmez. Varyantlar: circle, box, chips, slider (variants/slider.php).
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\CategoryShowcase;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$cats = array();
// Ürün görseli olmayan kategoride ilk ürünün görseli. Sorgu ağır (alt kategoriler + meta birleşimi) → 1 gün önbellek;
// ürün senkronu sık olduğu için yalnız kategori değişince yenilenir (görsel tazeliği burada önemsiz).
$first_img = static function ( int $term_id ): int {
	return (int) Cache::remember(
		'cat-first-img-' . $term_id . '-' . Cache::version( 'terms' ),
		DAY_IN_SECONDS,
		static function () use ( $term_id ) {
			$pid = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 1, 'fields' => 'ids', 'no_found_rows' => true, 'orderby' => 'none', 'update_post_meta_cache' => false, 'update_post_term_cache' => false, 'tax_query' => array( array( 'taxonomy' => 'product_cat', 'terms' => $term_id ) ), 'meta_key' => '_thumbnail_id' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
			return $pid ? (int) get_post_thumbnail_id( $pid[0] ) : 0;
		}
	);
};
$picked = array_filter( (array) $props['items'], static fn( $it ) => ! empty( $it['term'] ) );
if ( $picked ) {
	// Elle seçim: sıra, ikon, ad ve görsel için ürün panelden. Seçilen ürün silinmiş/yayından kalkmışsa otomatik davranışa düşer.
	$product_img = static function ( int $pid ): int {
		if ( $pid <= 0 || 'product' !== get_post_type( $pid ) || 'publish' !== get_post_status( $pid ) ) {
			return 0;
		}
		return (int) get_post_thumbnail_id( $pid );
	};
	foreach ( $picked as $it ) {
		$t = get_term( (int) $it['term'], 'product_cat' );
		if ( ! $t instanceof WP_Term ) {
			continue;
		}
		$img = CategoryShowcase::image(
			(int) $it['image'],
			$product_img( (int) ( $it['img_product'] ?? 0 ) ),
			(int) get_term_meta( $t->term_id, 'thumbnail_id', true ),
			static fn() => $first_img( $t->term_id )
		);
		if ( ! $img ) {
			continue; // Görseli bulunamayan kategori vitrinde gösterilmez.
		}
		$cats[] = array( 'name' => '' !== trim( (string) $it['label'] ) ? (string) $it['label'] : $t->name, 'url' => get_term_link( $t ), 'count' => (int) $t->count, 'img' => $img );
	}
} else {
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => (int) $props['parent'], 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => (int) $props['limit'] ) );
	foreach ( is_array( $terms ) ? $terms : array() as $t ) {
		if ( in_array( $t->slug, array( 'uncategorized', 'kategorisiz' ), true ) ) {
			continue;
		}
		$img = CategoryShowcase::image( 0, 0, (int) get_term_meta( $t->term_id, 'thumbnail_id', true ), static fn() => $first_img( $t->term_id ) );
		if ( ! $img ) {
			continue; // Görseli bulunamayan kategori vitrinde gösterilmez.
		}
		$cats[] = array( 'name' => $t->name, 'url' => get_term_link( $t ), 'count' => (int) $t->count, 'img' => $img );
	}
}
if ( ! $cats ) {
	return;
}
Render::variant( $component, $variant, array( 'cats' => $cats, 'p' => $props, 'variant' => $variant ) );
