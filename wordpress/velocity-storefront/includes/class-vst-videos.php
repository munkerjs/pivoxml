<?php
/**
 * Ürün videoları (PivoXML "Fotoğraf & Video"): PivoXML'e yüklenen MP4/WebM dosyasını sitenin medya kütüphanesine indirir.
 *
 *   POST velocity/v1/videos/sideload {url, key, title?}
 *     → {status:"ready", id, url, mime}   dosya zaten sitede (aynı key ile indirilmiş)
 *     → {status:"pending"}                indirme arka planda (WP-Cron tek seferlik iş) başladı / sürüyor
 *     → {status:"error", message}         son deneme başarısız oldu (hata bir kez bildirilir, sonraki çağrı yeniden dener)
 *
 * Büyük dosya (≤500 MB) istek süresine sığmaz; WordPress'in yükleme sınırına (upload_max_filesize) da takılmaz çünkü
 * dosyayı site kendisi indirir. Ürün meta'sı `_pm_videos` PivoXML'den Woo REST ile ayrıca yazılır; bu sınıf yalnız dosyayı getirir.
 *
 * @package VelocityStorefront
 */

defined( 'ABSPATH' ) || exit;

class VST_Videos {

	const META  = '_vst_video_key';
	const EVENT = 'vst_video_sideload';
	/** Yalnız PivoXML'in kendi video yolları (keyfi bir dosya indiricisi olmasın). */
	const PATH_RE = '#^/uploads/videos/v-[a-f0-9]{32}\.(mp4|webm)$#';

	public static function hooks() {
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		add_action( self::EVENT, array( __CLASS__, 'run' ), 10, 3 );
	}

	public static function routes() {
		register_rest_route(
			VST_REST_NS,
			'/videos/sideload',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, 'sideload' ),
				'permission_callback' => static function () {
					return current_user_can( 'manage_options' );
				},
			)
		);
	}

	private static function lock_key( $key ) {
		return 'vst_vid_lock_' . md5( $key );
	}

	private static function err_key( $key ) {
		return 'vst_vid_err_' . md5( $key );
	}

	/** Bu anahtarla daha önce indirilmiş ek. */
	private static function find( $key ) {
		$ids = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_status'    => 'inherit',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'no_found_rows'  => true,
				'meta_key'       => self::META, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value'     => $key, // phpcs:ignore WordPress.DB.SlowDBQuery
			)
		);
		return $ids ? (int) $ids[0] : 0;
	}

	private static function valid_url( $url ) {
		$p = wp_parse_url( $url );
		if ( ! $p || empty( $p['host'] ) || empty( $p['path'] ) || ! in_array( strtolower( (string) ( $p['scheme'] ?? '' ) ), array( 'http', 'https' ), true ) ) {
			return false;
		}
		return (bool) preg_match( self::PATH_RE, $p['path'] ) && wp_http_validate_url( $url );
	}

	public static function sideload( WP_REST_Request $r ) {
		$url   = esc_url_raw( (string) $r->get_param( 'url' ) );
		$key   = substr( sanitize_text_field( (string) $r->get_param( 'key' ) ), 0, 200 );
		$title = substr( sanitize_text_field( (string) $r->get_param( 'title' ) ), 0, 120 );
		if ( '' === $key || ! self::valid_url( $url ) ) {
			return new WP_Error( 'vst_bad_video', 'Geçersiz video adresi.', array( 'status' => 400 ) );
		}
		$id = self::find( $key );
		if ( $id ) {
			return rest_ensure_response(
				array(
					'status' => 'ready',
					'id'     => $id,
					'url'    => wp_get_attachment_url( $id ),
					'mime'   => get_post_mime_type( $id ),
				)
			);
		}
		$err = get_transient( self::err_key( $key ) );
		if ( $err ) {
			delete_transient( self::err_key( $key ) );
			return rest_ensure_response( array( 'status' => 'error', 'message' => (string) $err ) );
		}
		if ( ! get_transient( self::lock_key( $key ) ) ) {
			set_transient( self::lock_key( $key ), time(), 45 * MINUTE_IN_SECONDS );
			wp_schedule_single_event( time(), self::EVENT, array( $url, $key, $title ) );
			spawn_cron();
		}
		return rest_ensure_response( array( 'status' => 'pending' ) );
	}

	/** Arka plan işi (WP-Cron): dosyayı indir, türünü doğrula, medya kütüphanesine ekle. */
	public static function run( $url, $key, $title ) {
		if ( self::find( $key ) ) {
			delete_transient( self::lock_key( $key ) );
			return;
		}
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 0 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		$fail = static function ( $msg ) use ( $key ) {
			set_transient( self::err_key( $key ), $msg, HOUR_IN_SECONDS );
			delete_transient( self::lock_key( $key ) );
		};
		$tmp = download_url( $url, 1800 );
		if ( is_wp_error( $tmp ) ) {
			$fail( 'İndirilemedi: ' . $tmp->get_error_message() );
			return;
		}
		$name  = basename( (string) wp_parse_url( $url, PHP_URL_PATH ) );
		$check = wp_check_filetype_and_ext( $tmp, $name, array( 'mp4' => 'video/mp4', 'webm' => 'video/webm' ) );
		if ( empty( $check['type'] ) || ! in_array( $check['type'], array( 'video/mp4', 'video/webm' ), true ) ) {
			wp_delete_file( $tmp );
			$fail( 'Dosya MP4/WebM video değil.' );
			return;
		}
		$id = media_handle_sideload( array( 'name' => $name, 'tmp_name' => $tmp ), 0, '' !== $title ? $title : null );
		if ( is_wp_error( $id ) ) {
			wp_delete_file( $tmp );
			$fail( 'Medya kütüphanesine eklenemedi: ' . $id->get_error_message() );
			return;
		}
		update_post_meta( $id, self::META, $key );
		delete_transient( self::lock_key( $key ) );
	}
}
