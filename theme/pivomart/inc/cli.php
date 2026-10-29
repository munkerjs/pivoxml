<?php
/**
 * WP-CLI: wp pivomart preset apply <ad> | cache flush | slot get <yuva> | slot set <yuva> <dosya.json>
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Settings;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

WP_CLI::add_command(
	'pivomart',
	new class() {

		/**
		 * Ön ayarı uygular: settings.json mevcut ayarlarla birleştirilir (mağaza bilgileri korunur), layouts/*.json yuvalara yazılır.
		 *
		 * ## OPTIONS
		 * <action>
		 * : apply
		 * <name>
		 * : Ön ayar adı (presets/<ad>)
		 *
		 * @param array $args Argümanlar.
		 */
		public function preset( $args ) {
			list( $action, $name ) = array_pad( $args, 2, '' );
			$dir = PM_DIR . '/presets/' . sanitize_key( $name );
			if ( 'apply' !== $action || ! is_dir( $dir ) ) {
				WP_CLI::error( 'Kullanım: wp pivomart preset apply <ad>' );
			}
			$set = json_decode( (string) file_get_contents( $dir . '/settings.json' ), true );
			if ( is_array( $set ) ) {
				$saved = get_option( Settings::OPTION, array() );
				Settings::save( Settings::merge( is_array( $saved ) ? $saved : array(), $set ) );
				WP_CLI::log( 'Ayarlar uygulandı.' );
			}
			foreach ( glob( $dir . '/layouts/*.json' ) as $f ) {
				$slot = basename( $f, '.json' );
				$slot = preg_replace( '/^page-(\d+)$/', 'page:$1', $slot );
				$id   = Slots::save( $slot, (array) json_decode( (string) file_get_contents( $f ), true ), ucfirst( $name ) . ' — ' . $slot );
				WP_CLI::log( sprintf( '%s → #%d', $slot, $id ) );
			}
			Cache::bump( 'settings' );
			WP_CLI::success( 'Ön ayar uygulandı: ' . $name );
		}

		/**
		 * Önbellek: wp pivomart cache flush
		 *
		 * @param array $args Argümanlar.
		 */
		public function cache( $args ) {
			foreach ( Cache::GROUPS as $g ) {
				Cache::bump( $g );
			}
			$up = wp_upload_dir( null, false );
			foreach ( glob( $up['basedir'] . '/pivomart/cache/*' ) ?: array() as $f ) {
				@unlink( $f ); // phpcs:ignore
			}
			wp_cache_flush();
			WP_CLI::success( 'Pivomart önbelleği temizlendi.' );
		}

		/**
		 * Yuva: wp pivomart slot get <yuva> | wp pivomart slot set <yuva> <dosya.json>
		 *
		 * @param array $args Argümanlar.
		 */
		public function slot( $args ) {
			list( $action, $slot, $file ) = array_pad( $args, 3, '' );
			if ( 'get' === $action ) {
				WP_CLI::log( (string) wp_json_encode( Slots::get( $slot ), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ) );
				return;
			}
			if ( 'set' === $action && is_readable( $file ) ) {
				WP_CLI::success( '#' . Slots::save( $slot, (array) json_decode( (string) file_get_contents( $file ), true ) ) );
				return;
			}
			WP_CLI::error( 'Kullanım: wp pivomart slot get|set <yuva> [dosya]' );
		}
	}
);
