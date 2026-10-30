<?php
/**
 * Ön yüz hız ayarları (PageSpeed: "oluşturmayı engelleyen kaynaklar").
 * - <head>'e kuyruklanan tüm betikler (jQuery ve bağımlıları dahil) sayfanın sonuna taşınır: ilk boyama JS beklemez.
 *   Başlıkta jQuery kullanan satır içi betik olursa pm_head_scripts filtresiyle o tutamaç başlıkta bırakılır.
 * - Yalnız açılır pencere/kayan kutu çizen eklenti stilleri (pm_async_styles) beklemeden yüklenir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'wp_enqueue_scripts',
	static function () {
		if ( is_admin() || is_customize_preview() ) {
			return;
		}
		$ws   = wp_scripts();
		$keep = (array) apply_filters( 'pm_head_scripts', array() );
		$seen = array();
		$move = static function ( string $h ) use ( &$move, &$seen, $ws, $keep ) {
			if ( isset( $seen[ $h ] ) || in_array( $h, $keep, true ) || empty( $ws->registered[ $h ] ) ) {
				return;
			}
			$seen[ $h ] = true;
			$ws->add_data( $h, 'group', 1 );
			foreach ( (array) $ws->registered[ $h ]->deps as $d ) {
				$move( $d );
			}
		};
		foreach ( $ws->queue as $h ) {
			$move( $h );
		}
	},
	PHP_INT_MAX
);

add_filter(
	'style_loader_tag',
	static function ( $tag, $handle ) {
		$async = (array) apply_filters( 'pm_async_styles', array( 'vst-live-design', 'vst-live' ) );
		if ( is_admin() || ! in_array( $handle, $async, true ) || false !== strpos( $tag, 'onload=' ) ) {
			return $tag;
		}
		$lazy = preg_replace( '/\smedia=([\'"])all\1/', ' media="print" onload="this.media=\'all\'"', $tag, 1 );
		return $lazy === $tag ? $tag : $lazy . '<noscript>' . $tag . '</noscript>';
	},
	10,
	2
);

/*
 * Yeni yüklenen (PivoXML'in XML'den indirdiği dahil) JPEG/PNG görsellerin küçük boyutları WebP üretilir:
 * aynı kalitede ~%30 daha küçük dosya. Sunucu WebP desteklemiyorsa dokunulmaz. Orijinal dosya korunur.
 * Kapatmak için: add_filter( 'pm_webp_subsizes', '__return_false' ).
 */
add_filter(
	'image_editor_output_format',
	static function ( $formats ) {
		if ( ! apply_filters( 'pm_webp_subsizes', true ) || ! wp_image_editor_supports( array( 'mime_type' => 'image/webp' ) ) ) {
			return $formats;
		}
		$formats['image/jpeg'] = 'image/webp';
		$formats['image/png']  = 'image/webp';
		return $formats;
	}
);
