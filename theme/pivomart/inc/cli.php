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
		 * Elementor'la yapılmış düz metin sayfalarını tema içeriğine taşır (Woodmart/Elementor'dan çıkış).
		 * Yalnız metin/başlık parçacığı içeren sayfalar dönüştürülür; Elementor verisi silinmez (geri dönüş:
		 * _elementor_edit_mode=builder). Metindeki kargo eşiği/ücreti, telefon, e-posta [pm_bilgi] kısa koduna
		 * çevrilir → WooCommerce/mağaza ayarı değişince sayfa da değişir. Ön ayardaki pages.json kısa açıklamaları yazar.
		 *
		 * ## OPTIONS
		 * [--preset=<ad>]
		 * : Kısa açıklamalar için ön ayar (presets/<ad>/pages.json).
		 * [--dry-run]
		 * : Yalnız raporla.
		 *
		 * @param array $args  Argümanlar.
		 * @param array $assoc Seçenekler.
		 */
		public function migrate_pages( $args, $assoc ) {
			$dry   = isset( $assoc['dry-run'] );
			$text  = array( 'text-editor', 'heading', 'wd_text_block', 'wd_title', 'divider', 'spacer' );
			$pages = get_posts( array( 'post_type' => 'page', 'post_status' => 'any', 'posts_per_page' => -1, 'meta_key' => '_elementor_edit_mode', 'meta_value' => 'builder' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
			foreach ( $pages as $pg ) {
				if ( Slots::get( 'page:' . $pg->ID ) || in_array( $pg->ID, array( (int) get_option( 'page_on_front' ), (int) get_option( 'woocommerce_cart_page_id' ), (int) get_option( 'woocommerce_checkout_page_id' ), (int) get_option( 'woocommerce_myaccount_page_id' ) ), true ) ) {
					continue;
				}
				$data = json_decode( (string) get_post_meta( $pg->ID, '_elementor_data', true ), true );
				$html = array();
				$ok   = is_array( $data );
				$walk = static function ( array $els ) use ( &$walk, &$html, &$ok, $text ) {
					foreach ( $els as $el ) {
						$w = $el['widgetType'] ?? '';
						if ( $w ) {
							if ( ! in_array( $w, $text, true ) ) {
								$ok = false;
								return;
							}
							$st = $el['settings'] ?? array();
							if ( in_array( $w, array( 'heading', 'wd_title' ), true ) && ! empty( $st['title'] ) ) {
								$html[] = '<h2>' . esc_html( wp_strip_all_tags( $st['title'] ) ) . '</h2>';
							} elseif ( ! empty( $st['editor'] ) || ! empty( $st['text'] ) ) {
								$html[] = (string) ( $st['editor'] ?? $st['text'] );
							}
						}
						$walk( (array) ( $el['elements'] ?? array() ) );
					}
				};
				if ( $ok ) {
					$walk( $data );
				}
				if ( ! $ok || ! $html ) {
					WP_CLI::log( sprintf( 'Atlandı (metin dışı parçacık var): #%d %s', $pg->ID, $pg->post_title ) );
					continue;
				}
				$content = wp_kses_post( preg_replace( '#<(link|style|script)\b[^>]*>(.*?</\1>)?#is', '', implode( "\n", $html ) ) );
				$content = pm_cli_factify( $content );
				WP_CLI::log( sprintf( '%s #%d %s (%d karakter)', $dry ? 'Dönüşecek:' : 'Dönüştü:', $pg->ID, $pg->post_title, strlen( $content ) ) );
				if ( ! $dry ) {
					wp_update_post( array( 'ID' => $pg->ID, 'post_content' => $content ) );
					update_post_meta( $pg->ID, '_pm_from_elementor', gmdate( 'c' ) );
					delete_post_meta( $pg->ID, '_elementor_edit_mode' );
				}
			}
			$name = sanitize_key( $assoc['preset'] ?? '' );
			$file = $name ? PM_DIR . '/presets/' . $name . '/pages.json' : '';
			if ( $file && is_readable( $file ) ) {
				foreach ( (array) json_decode( (string) file_get_contents( $file ), true ) as $id => $pdata ) {
					if ( ! $dry && get_post( (int) $id ) && ! empty( $pdata['excerpt'] ) ) {
						wp_update_post( array( 'ID' => (int) $id, 'post_excerpt' => sanitize_text_field( $pdata['excerpt'] ) ) );
					}
				}
				WP_CLI::log( 'Kısa açıklamalar yazıldı.' );
			}
			Cache::bump( 'settings' );
			WP_CLI::success( 'Sayfa taşıma bitti.' );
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

/**
 * Metindeki mağaza bilgilerini [pm_bilgi] kısa koduna çevirir (yalnız bugünkü değerle birebir eşleşenler).
 */
function pm_cli_factify( string $html ): string {
	$f   = \Pivomart\Facts::all();
	$num = static function ( $v ): string {
		$s = number_format( (float) $v, 0, ',', '.' );
		return '(?:' . preg_quote( $s, '/' ) . '|' . preg_quote( (string) (int) $v, '/' ) . ')(?:,00)?\s?(?:TL|₺|TRY)';
	};
	foreach ( array( 'ucretsiz_kargo_esigi', 'kargo_ucreti' ) as $k ) {
		if ( ! empty( $f[ $k ] ) ) {
			$html = preg_replace( '/' . $num( $f[ $k ] ) . '/u', '[pm_bilgi anahtar="' . $k . '"]', $html );
		}
	}
	if ( ! empty( $f['eposta'] ) ) {
		$html = str_replace( $f['eposta'], '[pm_bilgi anahtar="eposta"]', $html );
	}
	if ( ! empty( $f['telefon'] ) ) {
		// Telefonun son 7 hanesi aynıysa (boşluk/ülke kodu biçimi fark etmez) kısa koda çevir.
		$d = substr( preg_replace( '/\D/', '', $f['telefon'] ), -10 );
		$html = preg_replace_callback(
			'/(?:\+?90\s?)?\(?0?\s?\d{3}\)?[\s.]?\d{3}[\s.]?\d{2}[\s.]?\d{2}/',
			static fn( $m ) => substr( preg_replace( '/\D/', '', $m[0] ), -10 ) === $d ? '[pm_bilgi anahtar="telefon"]' : $m[0],
			$html
		);
	}
	if ( ! empty( $f['hazirlik_gunu'] ) && is_numeric( $f['hazirlik_gunu'] ) ) {
		$html = preg_replace( '/\b' . (int) $f['hazirlik_gunu'] . '(\s*iş günü içerisinde hazırlanarak)/u', '[pm_bilgi anahtar="hazirlik_gunu"]$1', $html );
	}
	return $html;
}
