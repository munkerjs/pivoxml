<?php
/**
 * "Benzer ürünler" kategori kademeleri (WordPress'ten bağımsız, birim testli).
 *
 * WooCommerce benzerleri ürünün TÜM kategorilerinden toplar; ürün geniş bir üst kategoriye de bağlıysa ("Ciltleme Ürünleri")
 * o kategorinin çok satanları (ör. yaka askı ipi) laminasyon makinesinin altına gelir. Burada önce en özel kategoriler
 * (ürünün başka bir kategorisinin atası OLMAYANLAR) kullanılır; yetmezse genel kategoriler tamamlar.
 *
 * @package Pivomart
 */

namespace Pivomart;

final class Related {

	/**
	 * @param int[]           $cats      Ürünün kategorileri.
	 * @param array<int,int[]> $ancestors Kategori => ata kategorileri.
	 * @return array{specific:int[],broad:int[]}
	 */
	public static function tiers( array $cats, array $ancestors ): array {
		$cats  = array_values( array_unique( array_map( 'intval', $cats ) ) );
		$above = array();
		foreach ( $cats as $c ) {
			foreach ( $ancestors[ $c ] ?? array() as $a ) {
				$above[ (int) $a ] = true;
			}
		}
		$specific = array();
		$broad    = array();
		foreach ( $cats as $c ) {
			if ( isset( $above[ $c ] ) ) {
				$broad[] = $c;
			} else {
				$specific[] = $c;
			}
		}
		return array( 'specific' => $specific, 'broad' => $broad );
	}

	/** Önce özel kademe (kendi sırasıyla), sonra genel; tekrar yok, en çok $limit. @return int[] */
	public static function merge( array $specific, array $broad, int $limit ): array {
		$out = array();
		foreach ( array_merge( $specific, $broad ) as $id ) {
			$id = (int) $id;
			if ( $id > 0 && ! in_array( $id, $out, true ) ) {
				$out[] = $id;
				if ( count( $out ) >= $limit ) {
					break;
				}
			}
		}
		return $out;
	}
}
