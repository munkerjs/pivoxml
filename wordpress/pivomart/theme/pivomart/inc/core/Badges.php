<?php
/**
 * Ürün rozetleri — yalnız gerçek veriden (spec 5B/7A). Saf PHP.
 * Sıra: indirim, yeni, kargo bedava, çok satan, fiyatı düştü, son N ürün. Tükendiyse yalnız "Tükendi". En fazla 3.
 * Etiketler $cfg['labels'] ile verilebilir (WP katmanı panel metinlerini geçirir; boş etiket = rozet gösterilmez).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Badges {

	public const LABELS = array(
		'out_of_stock'  => 'Tükendi',
		'new'           => 'Yeni',
		'free_shipping' => 'Kargo bedava',
		'best_seller'   => 'Çok satan',
		'price_drop'    => 'Fiyatı düştü %{oran}',
		'low_stock'     => 'Son {adet} ürün',
	);

	public static function for( array $p, array $cfg ): array {
		$l = array_merge( self::LABELS, (array) ( $cfg['labels'] ?? array() ) );
		if ( 'outofstock' === ( $p['stock_status'] ?? '' ) ) {
			return '' === (string) $l['out_of_stock'] ? array() : array( array( 'type' => 'out_of_stock', 'label' => (string) $l['out_of_stock'] ) );
		}
		$out     = array();
		$regular = (float) ( $p['regular'] ?? 0 );
		$price   = (float) ( $p['price'] ?? 0 );
		if ( ! empty( $p['on_sale'] ) && $regular > 0 && $price < $regular ) {
			$out[] = array( 'type' => 'sale', 'label' => '%' . (int) round( ( $regular - $price ) / $regular * 100 ) );
		}
		$days = (int) ( $cfg['new_days'] ?? 0 );
		if ( $days > 0 && ! empty( $p['created_ts'] ) && ( (int) $p['now_ts'] - (int) $p['created_ts'] ) <= $days * 86400 ) {
			$out[] = array( 'type' => 'new', 'label' => (string) $l['new'] );
		}
		$min = $cfg['free_min'] ?? null;
		if ( ! empty( $p['free_shipping_flag'] ) || ( null !== $min && $min > 0 && $price >= (float) $min ) ) {
			$out[] = array( 'type' => 'free_shipping', 'label' => (string) $l['free_shipping'] );
		}
		if ( ! empty( $p['best_seller'] ) ) {
			$out[] = array( 'type' => 'best_seller', 'label' => (string) $l['best_seller'] );
		}
		if ( ! empty( $p['price_dropped_30d'] ) ) {
			// {oran}: önceki 30 günün en düşük fiyatına göre düşüş yüzdesi (yoksa yer tutucu ve önündeki "%" atılır).
			$pct   = (int) ( $p['price_drop_pct'] ?? 0 );
			$label = $pct > 0 ? str_replace( '{oran}', (string) $pct, (string) $l['price_drop'] ) : trim( (string) preg_replace( '/\s*%?\{oran\}/u', '', (string) $l['price_drop'] ) );
			$out[] = array( 'type' => 'price_drop', 'label' => $label );
		}
		$qty = $p['stock_qty'] ?? null;
		$low = (int) ( $cfg['low_stock'] ?? 0 );
		if ( null !== $qty && $low > 0 && (int) $qty > 0 && (int) $qty <= $low ) {
			$out[] = array( 'type' => 'low_stock', 'label' => str_replace( '{adet}', (string) (int) $qty, (string) $l['low_stock'] ) );
		}
		return array_slice( array_values( array_filter( $out, static fn( $b ) => '' !== $b['label'] ) ), 0, 3 );
	}
}
