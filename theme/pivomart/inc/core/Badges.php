<?php
/**
 * Ürün rozetleri — yalnız gerçek veriden (spec 5B/7A). Saf PHP.
 * Sıra: indirim, yeni, kargo bedava, çok satan, fiyatı düştü, son N ürün. Tükendiyse yalnız "Tükendi". En fazla 3.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Badges {

	public static function for( array $p, array $cfg ): array {
		if ( 'outofstock' === ( $p['stock_status'] ?? '' ) ) {
			return array( array( 'type' => 'out_of_stock', 'label' => 'Tükendi' ) );
		}
		$out     = array();
		$regular = (float) ( $p['regular'] ?? 0 );
		$price   = (float) ( $p['price'] ?? 0 );
		if ( ! empty( $p['on_sale'] ) && $regular > 0 && $price < $regular ) {
			$out[] = array( 'type' => 'sale', 'label' => '%' . (int) round( ( $regular - $price ) / $regular * 100 ) );
		}
		$days = (int) ( $cfg['new_days'] ?? 0 );
		if ( $days > 0 && ! empty( $p['created_ts'] ) && ( (int) $p['now_ts'] - (int) $p['created_ts'] ) <= $days * 86400 ) {
			$out[] = array( 'type' => 'new', 'label' => 'Yeni' );
		}
		$min = $cfg['free_min'] ?? null;
		if ( ! empty( $p['free_shipping_flag'] ) || ( null !== $min && $min > 0 && $price >= (float) $min ) ) {
			$out[] = array( 'type' => 'free_shipping', 'label' => 'Kargo bedava' );
		}
		if ( ! empty( $p['best_seller'] ) ) {
			$out[] = array( 'type' => 'best_seller', 'label' => 'Çok satan' );
		}
		if ( ! empty( $p['price_dropped_30d'] ) ) {
			$out[] = array( 'type' => 'price_drop', 'label' => 'Fiyatı düştü' );
		}
		$qty = $p['stock_qty'] ?? null;
		$low = (int) ( $cfg['low_stock'] ?? 0 );
		if ( null !== $qty && $low > 0 && (int) $qty > 0 && (int) $qty <= $low ) {
			$out[] = array( 'type' => 'low_stock', 'label' => 'Son ' . (int) $qty . ' ürün' );
		}
		return array_slice( $out, 0, 3 );
	}
}
