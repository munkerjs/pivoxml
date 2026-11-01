<?php
/**
 * Uyumlu / bağlantılı ürün grupları — veri biçimi (WordPress'ten bağımsız, birim testli).
 *
 * Kaynak: ürün meta "_pm_related" (JSON dizi). Her grup:
 *   { "key": "etiket", "label": "Uyumlu etiketler", "reverse_label": "Uyumlu makineler",
 *     "skus": ["18444"], "ids": [123], "source": "pivoxml" | "manual" }
 * label: bu üründe gösterilen başlık; reverse_label: bağlanan üründe (ters yönde) gösterilen başlık.
 *
 * @package Pivomart
 */

namespace Pivomart;

final class Relations {

	const META       = '_pm_related';
	const MAX_GROUPS = 8;
	const MAX_ITEMS  = 60;

	/** @param string|array $raw */
	public static function parse( $raw ): array {
		if ( is_string( $raw ) ) {
			$raw = json_decode( $raw, true );
		}
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$out = array();
		foreach ( array_values( $raw ) as $i => $g ) {
			if ( ! is_array( $g ) ) {
				continue;
			}
			$skus = array();
			foreach ( (array) ( $g['skus'] ?? array() ) as $s ) {
				$s = is_scalar( $s ) ? trim( strip_tags( (string) $s ) ) : '';
				$s = preg_replace( '/[^\p{L}\p{N}._\-\/ ]/u', '', $s );
				if ( '' !== $s && strlen( $s ) <= 100 && ! in_array( $s, $skus, true ) ) {
					$skus[] = $s;
				}
			}
			$ids = array();
			foreach ( (array) ( $g['ids'] ?? array() ) as $id ) {
				if ( is_numeric( $id ) && (int) $id > 0 && ! in_array( (int) $id, $ids, true ) ) {
					$ids[] = (int) $id;
				}
			}
			if ( ! $skus && ! $ids ) {
				continue;
			}
			$key = isset( $g['key'] ) && is_scalar( $g['key'] ) ? strtolower( preg_replace( '/[^a-z0-9_-]/i', '', (string) $g['key'] ) ) : '';
			$out[] = array(
				'key'           => '' !== $key ? substr( $key, 0, 40 ) : 'g' . ( $i + 1 ),
				'label'         => self::text( $g['label'] ?? '' ) ?: 'Uyumlu ürünler',
				'reverse_label' => self::text( $g['reverse_label'] ?? '' ),
				'skus'          => array_slice( $skus, 0, self::MAX_ITEMS ),
				'ids'           => array_slice( $ids, 0, self::MAX_ITEMS ),
				'source'        => 'manual' === ( $g['source'] ?? '' ) ? 'manual' : 'pivoxml',
			);
			if ( count( $out ) >= self::MAX_GROUPS ) {
				break;
			}
		}
		return $out;
	}

	/** Yöneticinin elle seçtiği grup: besleme gruplarına dokunmadan eklenir/değiştirilir/kaldırılır. */
	public static function with_manual( array $groups, array $ids, string $label, string $reverse ): array {
		$groups = array_values( array_filter( $groups, static fn( $g ) => 'manual' !== $g['source'] ) );
		$ids    = array_values( array_unique( array_filter( array_map( 'intval', $ids ), static fn( $v ) => $v > 0 ) ) );
		if ( $ids ) {
			$groups[] = self::parse( array( array( 'key' => 'manual', 'label' => $label, 'reverse_label' => $reverse, 'ids' => $ids, 'source' => 'manual' ) ) )[0];
		}
		return $groups;
	}

	private static function text( $v ): string {
		return is_scalar( $v ) ? trim( mb_substr( preg_replace( '/\s+/u', ' ', strip_tags( (string) $v ) ), 0, 80 ) ) : '';
	}
}
