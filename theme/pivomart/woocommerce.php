<?php
/**
 * WooCommerce şablon girişi: arşivler archive-body bileşeniyle; ürün sayfası content-single-product.php ile.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

get_header();
if ( is_singular( 'product' ) ) {
	echo '<div class="pm-container pm-product-wrap">';
	do_action( 'woocommerce_before_main_content' );
	while ( have_posts() ) {
		the_post();
		wc_get_template_part( 'content', 'single-product' );
	}
	do_action( 'woocommerce_after_main_content' );
	echo '</div>';
} else {
	echo Render::structural( 'archive-body' ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
}
get_footer();
