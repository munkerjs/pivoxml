<?php
/**
 * Ürün videoları — veri biçimi (WordPress'ten bağımsız, birim testli).
 *
 * Kaynak: ürün meta "_pm_videos" (PivoXML "Fotoğraf & Video", JSON dizi):
 *   [{ "type": "youtube", "id": "dQw4w9WgXcQ", "title": "…" }, { "type": "file", "url": "https://site/…/v.mp4", "mime": "video/mp4" }]
 * Ürün görselinin köşesindeki "Videoyu İzle" butonu ve izleme penceresi bunu kullanır. Bozuk/bilinmeyen kayıt atılır.
 *
 * @package Pivomart
 */

namespace Pivomart;

final class Videos {

	const META = '_pm_videos';
	const MAX  = 10;

	/** @param string|array $raw */
	public static function parse( $raw ): array {
		if ( is_string( $raw ) ) {
			$raw = json_decode( $raw, true );
		}
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$out  = array();
		$seen = array();
		foreach ( $raw as $v ) {
			if ( ! is_array( $v ) ) {
				continue;
			}
			$title = isset( $v['title'] ) && is_scalar( $v['title'] ) ? trim( preg_replace( '/\s+/u', ' ', strip_tags( (string) $v['title'] ) ) ) : '';
			$title = function_exists( 'mb_substr' ) ? mb_substr( $title, 0, 120 ) : substr( $title, 0, 120 );
			$item  = null;
			if ( 'youtube' === ( $v['type'] ?? '' ) ) {
				$id = is_scalar( $v['id'] ?? null ) ? (string) $v['id'] : '';
				if ( preg_match( '/^[A-Za-z0-9_-]{11}$/', $id ) ) {
					$item = array( 'type' => 'youtube', 'id' => $id );
				}
			} elseif ( 'file' === ( $v['type'] ?? '' ) ) {
				$url  = is_scalar( $v['url'] ?? null ) ? trim( (string) $v['url'] ) : '';
				$path = (string) parse_url( $url, PHP_URL_PATH );
				$ok   = preg_match( '#^https?://#i', $url ) && false !== filter_var( $url, FILTER_VALIDATE_URL ) && preg_match( '/\.(mp4|webm)$/i', $path )
					&& ! preg_match( '/["\'<>\s]/', $url );
				if ( $ok ) {
					$mime = preg_match( '/\.webm$/i', $path ) ? 'video/webm' : 'video/mp4';
					$item = array( 'type' => 'file', 'url' => $url, 'mime' => $mime );
				}
			}
			if ( ! $item ) {
				continue;
			}
			$key = 'youtube' === $item['type'] ? 'yt:' . $item['id'] : 'f:' . $item['url'];
			if ( isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			if ( '' !== $title ) {
				$item['title'] = $title;
			}
			$out[] = $item;
			if ( count( $out ) >= self::MAX ) {
				break;
			}
		}
		return $out;
	}

	/**
	 * Açıklamanın altındaki "Ürün videoları" galerisi gösterilsin mi? Ayar `product.video_gallery`:
	 * multi = 2+ video (tek videoda görseldeki "Videoyu İzle" yeter), always = 1+, off = hiç.
	 */
	public static function show_gallery( string $mode, int $count ): bool {
		if ( 'off' === $mode || $count < 1 ) {
			return false;
		}
		return 'always' === $mode ? true : $count >= 2;
	}

	/** Galeri küçük resmi: YouTube'un kendi kapak görseli; dosya videosunda boş (karesi tarayıcıda videodan alınır). */
	public static function thumb( array $v ): string {
		return 'youtube' === ( $v['type'] ?? '' ) && preg_match( '/^[A-Za-z0-9_-]{11}$/', (string) ( $v['id'] ?? '' ) )
			? 'https://i.ytimg.com/vi/' . $v['id'] . '/hqdefault.jpg'
			: '';
	}
}
