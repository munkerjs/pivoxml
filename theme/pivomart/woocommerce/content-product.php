<?php
/**
 * Döngüdeki ürün → Pivomart kart bileşeni (ayarlardaki varyant).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

global $product;
if ( empty( $product ) || ! $product->is_visible() ) {
	return;
}
echo Render::structural( 'product-card', array( 'product' => $product ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
