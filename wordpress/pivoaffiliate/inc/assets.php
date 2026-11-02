<?php
/**
 * Varlıklar: alt temanın derlenmiş CSS/JS'i Pivomart'ın sayfa başına tek paketine eklenir (pm_asset_files).
 * Kaynak assets/src → derleme `node build.mjs` → assets/dist/pa.{css,js}.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_filter(
	'pm_asset_files',
	static function ( array $files, string $ext ): array {
		$f = PA_DIR . '/assets/dist/pa.' . ( 'css' === $ext ? 'css' : 'js' );
		if ( is_file( $f ) ) {
			$files[] = $f;
		}
		return $files;
	},
	10,
	2
);
