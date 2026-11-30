<?php
/**
 * Sepet önerileri sıralaması (saf). Mağaza sahibinin seçtiği ürünler (cart.featured; PivoXML panelinden ya da
 * Pivomart > Sepet ve ödeme) otomatik önerilerin ÖNÜNE geçer. Ücretsiz kargoya kalan tutar varsa sabit listede
 * o tutarı tamamlayan fiyattakiler öne alınır (otomatik önerilerle aynı fiyat penceresi); kendi aralarında
 * mağaza sahibinin sırası korunur.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class CartSuggest {

	/** Otomatik önerilerle aynı fiyat penceresi: kalan / 1.18 … kalan × 2.2. */
	public static function fits( float $price, float $remaining ): bool {
		return $remaining > 0 && $price >= $remaining / 1.18 && $price <= $remaining * 2.2;
	}

	/**
	 * @param array<int,float> $featured  Kimlik → gösterilen fiyat (mağaza sahibinin sırasıyla; uygun olmayanlar çağıranca ayıklanmış).
	 * @param float|null       $remaining Ücretsiz kargoya kalan (null/0 = eşik yok ya da aşıldı).
	 * @return int[]
	 */
	public static function order_featured( array $featured, ?float $remaining ): array {
		$first = array();
		$rest  = array();
		foreach ( $featured as $id => $price ) {
			if ( null !== $remaining && self::fits( (float) $price, $remaining ) ) {
				$first[] = (int) $id;
			} else {
				$rest[] = (int) $id;
			}
		}
		return array_merge( $first, $rest );
	}

	/**
	 * Sabit liste önde, ardından otomatik öneriler; tekrarsız, sepettekiler hariç, en çok $limit.
	 *
	 * @param int[] $featured Sıralanmış sabit liste.
	 * @param int[] $auto     Otomatik öneriler.
	 * @param int[] $in_cart  Sepetteki ürünler.
	 * @return int[]
	 */
	public static function merge( array $featured, array $auto, array $in_cart, int $limit ): array {
		$out = array();
		if ( $limit < 1 ) {
			return $out;
		}
		$seen = array_fill_keys( array_map( 'intval', $in_cart ), true );
		foreach ( array_merge( $featured, $auto ) as $id ) {
			$id = (int) $id;
			if ( $id <= 0 || isset( $seen[ $id ] ) ) {
				continue;
			}
			$seen[ $id ] = true;
			$out[]       = $id;
			if ( count( $out ) >= $limit ) {
				break;
			}
		}
		return $out;
	}
}
