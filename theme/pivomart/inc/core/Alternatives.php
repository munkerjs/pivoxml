<?php
/**
 * Alternatif ürün sırası (saf): elle seçilenler → aynı marka + alt kategori → aynı alt kategori.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Alternatives {

	/** @return int[] */
	public static function merge( array $manual, array $same_brand_cat, array $same_cat, int $exclude, int $limit = 6 ): array {
		$out = array();
		foreach ( array( $manual, $same_brand_cat, $same_cat ) as $list ) {
			foreach ( $list as $id ) {
				$id = (int) $id;
				if ( $id > 0 && $id !== $exclude && ! in_array( $id, $out, true ) ) {
					$out[] = $id;
					if ( count( $out ) >= $limit ) {
						return $out;
					}
				}
			}
		}
		return $out;
	}
}
