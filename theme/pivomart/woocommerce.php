<?php
/**
 * WooCommerce şablon girişi: arşivler archive-body bileşeniyle; ürün sayfası (Plan B) şimdilik Woo içeriği.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

get_header();
if ( is_singular( 'product' ) ) {
	echo '<div class="pm-container pm-product-wrap">';
	woocommerce_content();
	echo '</div>';
} else {
	echo Render::structural( 'archive-body' ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
}
get_footer();
