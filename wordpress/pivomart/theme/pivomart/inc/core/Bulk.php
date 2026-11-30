<?php
/**
 * Ürün sayfası "Kurumsal / toplu alım" kartı — ürün bazında ayar (WordPress'ten bağımsız, birim testli).
 *
 * Kaynak: ürün meta "_pm_bulk" (PivoXML ürün detayı > "Toplu & Kurumsal Sipariş", JSON):
 *   { "mode": "default"|"show"|"hide", "label": "…", "text": "…", "url": "https://…", "minQty": 50, "wa": "…{urun}…" }
 * default = sitenin ayarı (product.show_bulk / product.bulk) geçerli; show = site kapalı olsa da bu üründe göster;
 * hide = bu üründe gizle. Boş alanlar site ayarına düşer. Bozuk meta = default.
 *
 * @package Pivomart
 */

namespace Pivomart;

final class Bulk {

	const META = '_pm_bulk';

	/** @param string|array $raw */
	public static function parse( $raw ): array {
		if ( is_string( $raw ) ) {
			$raw = '' === trim( $raw ) ? array() : json_decode( $raw, true );
		}
		$raw  = is_array( $raw ) ? $raw : array();
		$mode = isset( $raw['mode'] ) && in_array( $raw['mode'], array( 'show', 'hide' ), true ) ? $raw['mode'] : 'default';
		$txt  = static function ( $v, int $n ): string {
			$s = is_string( $v ) ? trim( (string) preg_replace( '/\s+/u', ' ', strip_tags( $v ) ) ) : '';
			return mb_substr( $s, 0, $n );
		};
		$url = isset( $raw['url'] ) && is_string( $raw['url'] ) && preg_match( '#^(https?://|mailto:|tel:|/)[^\s"<>]*$#i', trim( $raw['url'] ) ) ? trim( $raw['url'] ) : '';
		$min = isset( $raw['minQty'] ) ? (int) $raw['minQty'] : 0;
		return array(
			'mode'   => $mode,
			'label'  => $txt( $raw['label'] ?? '', 120 ),
			'text'   => $txt( $raw['text'] ?? '', 240 ),
			'url'    => mb_substr( $url, 0, 500 ),
			'minQty' => $min > 1 ? min( $min, 1000000 ) : 0,
			'wa'     => $txt( $raw['wa'] ?? '', 300 ),
		);
	}

	/**
	 * Site ayarı + ürün ayarı → gösterilecek kart ya da null.
	 * @param bool  $site_on   product.show_bulk
	 * @param array $site      product.bulk {label,url}
	 * @param array $over      parse() çıktısı
	 * @return array{label:string,text:string,url:string,minQty:int,wa:string}|null  url boşsa çağıran WhatsApp'a düşer.
	 */
	public static function resolve( bool $site_on, array $site, array $over ): ?array {
		if ( 'hide' === $over['mode'] || ( ! $site_on && 'show' !== $over['mode'] ) ) {
			return null;
		}
		$label = '' !== $over['label'] ? $over['label'] : (string) ( $site['label'] ?? '' );
		return array(
			'label'  => '' !== $label ? $label : 'Toplu alım için teklif alın',
			'text'   => $over['text'],
			'url'    => '' !== $over['url'] ? $over['url'] : (string) ( $site['url'] ?? '' ),
			'minQty' => $over['minQty'],
			'wa'     => $over['wa'],
		);
	}
}
