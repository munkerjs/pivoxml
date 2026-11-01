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
		 * Demo kurulumu: wp pivomart demo list | apply <ad> [--parts=design,home,footer] | undo
		 *
		 * @param array $args  Argümanlar.
		 * @param array $assoc Seçenekler.
		 */
		public function demo( $args, $assoc ) {
			list( $action, $name ) = array_pad( $args, 2, '' );
			if ( 'list' === $action ) {
				foreach ( pm_demos() as $d ) {
					WP_CLI::log( sprintf( '%-12s %s — %s', $d['id'], $d['title'], $d['text'] ) );
				}
				return;
			}
			if ( 'undo' === $action ) {
				$err = pm_demo_undo();
				'' === $err ? WP_CLI::success( 'Geri alındı.' ) : WP_CLI::error( $err );
				return;
			}
			if ( 'apply' !== $action || '' === $name ) {
				WP_CLI::error( 'Kullanım: wp pivomart demo list | apply <ad> [--parts=design,home,footer] | undo' );
			}
			$parts = isset( $assoc['parts'] ) ? explode( ',', (string) $assoc['parts'] ) : array( 'design', 'home', 'footer' );
			$err   = pm_demo_apply( $name, $parts );
			'' === $err ? WP_CLI::success( 'Demo kuruldu: ' . $name ) : WP_CLI::error( $err );
		}

		/**
		 * Elementor/Woodmart ile yapılmış iç sayfaları (sözleşmeler, bilgi sayfaları) tema içeriğine taşır.
		 * Parçacık türü bilinmese de çalışır (Elementor etkinse sayfa çizdirilir, değilse tüm metin alanları toplanır);
		 * mağaza bilgileri [pm_bilgi] kısa koduna çevrilir, eşleşmeyen telefon/e-posta/IBAN raporlanır.
		 * Ürün/vitrin sayfaları atlanır (tema düzeniyle kurulur). Ayrıntı: inc/migrate.php.
		 *
		 * ## OPTIONS
		 * [--page=<id>]
		 * : Yalnız bu sayfa(lar) (virgülle).
		 * [--dry-run]
		 * : Değiştirmeden raporla.
		 * [--show]
		 * : Dönüşen HTML'i de yazdır (gözden geçirmek için).
		 * [--force]
		 * : Daha önce taşınmış sayfayı yeniden işle.
		 * [--preset=<ad>]
		 * : Kısa açıklamalar için ön ayar (presets/<ad>/pages.json).
		 *
		 * @param array $args  Argümanlar.
		 * @param array $assoc Seçenekler.
		 */
		public function migrate_pages( $args, $assoc ) {
			$dry  = isset( $assoc['dry-run'] );
			$rows = pm_migrate_pages(
				array(
					'ids'   => isset( $assoc['page'] ) ? explode( ',', (string) $assoc['page'] ) : array(),
					'dry'   => $dry,
					'force' => isset( $assoc['force'] ),
				)
			);
			$label = array( 'migrated' => 'Taşındı', 'would' => 'Taşınacak', 'skipped' => 'Atlandı' );
			foreach ( $rows as $r ) {
				WP_CLI::log( sprintf( '%s #%d %s%s', $label[ $r['status'] ], $r['id'], $r['title'], 'skipped' === $r['status'] ? ' — ' . $r['reason'] : sprintf( ' (%d karakter, %d mağaza bilgisi kısa koda çevrildi, yol: %s)', $r['chars'], $r['facts'], $r['via'] ) ) );
				if ( $r['check'] ) {
					WP_CLI::warning( '  Kontrol edin (mağaza bilgileriyle eşleşmedi): ' . implode( ' · ', $r['check'] ) );
				}
				if ( isset( $assoc['show'] ) && $r['html'] ) {
					WP_CLI::log( $r['html'] . "\n" );
				}
			}
			$name = sanitize_key( $assoc['preset'] ?? '' );
			$file = $name ? PM_DIR . '/presets/' . $name . '/pages.json' : '';
			if ( $file && is_readable( $file ) && ! $dry ) {
				foreach ( (array) json_decode( (string) file_get_contents( $file ), true ) as $id => $pdata ) {
					if ( get_post( (int) $id ) && ! empty( $pdata['excerpt'] ) ) {
						wp_update_post( array( 'ID' => (int) $id, 'post_excerpt' => sanitize_text_field( $pdata['excerpt'] ) ) );
					}
				}
				WP_CLI::log( 'Kısa açıklamalar yazıldı.' );
			}
			WP_CLI::success( $dry ? 'Deneme bitti (değişiklik yapılmadı).' : 'Sayfa taşıma bitti.' );
		}

		/**
		 * Uyumlu ürün tablosunu ürün metalarından (_pm_related) yeniden kurar: wp pivomart relations rebuild
		 *
		 * @param array $args Argümanlar.
		 */
		public function relations( $args ) {
			if ( 'rebuild' !== ( $args[0] ?? '' ) ) {
				WP_CLI::error( 'Kullanım: wp pivomart relations rebuild' );
			}
			global $wpdb;
			$wpdb->query( "TRUNCATE TABLE {$wpdb->prefix}pm_relations" ); // phpcs:ignore WordPress.DB
			$ids = $wpdb->get_col( $wpdb->prepare( "SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key = %s", \Pivomart\Relations::META ) ); // phpcs:ignore WordPress.DB
			foreach ( $ids as $id ) {
				pm_relations_sync( (int) $id );
			}
			WP_CLI::success( sprintf( '%d ürünün bağlantıları yeniden kuruldu.', count( $ids ) ) );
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
