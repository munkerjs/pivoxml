<?php
/**
 * Plugin Name: Pivomart kanca denetimi (yalnız yerel)
 * Description: ?pm_audit=1 ile standart WooCommerce kancalarına <!--hook:ad--> işareti basar (spec 6A testi).
 */
defined( 'ABSPATH' ) || exit;
if ( 'local' !== wp_get_environment_type() || empty( $_GET['pm_audit'] ) ) { // phpcs:ignore
	return;
}
$pm_hooks = array(
	'woocommerce_before_main_content', 'woocommerce_before_single_product', 'woocommerce_before_single_product_summary',
	'woocommerce_single_product_summary', 'woocommerce_before_add_to_cart_form', 'woocommerce_before_add_to_cart_button',
	'woocommerce_after_add_to_cart_button', 'woocommerce_after_add_to_cart_form', 'woocommerce_product_meta_start',
	'woocommerce_product_meta_end', 'woocommerce_after_single_product_summary', 'woocommerce_after_single_product',
	'woocommerce_after_main_content', 'woocommerce_archive_description', 'woocommerce_before_shop_loop',
	'woocommerce_before_shop_loop_item', 'woocommerce_before_shop_loop_item_title', 'woocommerce_shop_loop_item_title',
	'woocommerce_after_shop_loop_item_title', 'woocommerce_after_shop_loop_item', 'woocommerce_after_shop_loop',
	'woocommerce_before_cart', 'woocommerce_before_cart_table', 'woocommerce_after_cart_table', 'woocommerce_cart_collaterals',
	'woocommerce_after_cart', 'wp_body_open',
);
foreach ( $pm_hooks as $h ) {
	add_action( $h, static function () use ( $h ) { echo '<!--hook:' . esc_html( $h ) . '-->'; }, -9999 );
}
