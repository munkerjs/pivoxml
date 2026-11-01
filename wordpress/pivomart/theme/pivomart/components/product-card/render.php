<?php
/**
 * Ürün kartı. $ctx['product'] (WC_Product) gerekir; önbelleklenmez (Woo fiyat filtreleri canlı çalışsın).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$product = $ctx['product'] ?? null;
if ( ! $product instanceof WC_Product ) {
	return;
}
Render::variant( $component, $variant, array( 'product' => $product, 'd' => pm_card_data( $product ), 'mod' => $variant ) );
