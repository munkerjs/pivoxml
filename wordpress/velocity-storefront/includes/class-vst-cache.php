<?php
/**
 * Cache temizleme — SaaS bir config push edince (paket, ayar, sayfa) sayfa cache'i temizlenmezse
 * değişiklik görünmez. Bu sınıf LiteSpeed + yaygın cache eklentilerini temizler ve
 * `velocity/v1/purge` ucunu sunar (SaaS istediğinde purge çağırır).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Cache
 */
class VST_Cache {

	/** Tüm sayfa cache'ini temizle (LiteSpeed + WP Rocket + W3TC + WP Super Cache). */
	public static function purge_all() {
		do_action( 'litespeed_purge_all' );
		// SUNUCU-seviyesi LSCache: X-LiteSpeed-Purge REST yanıtında çoğu LSWS'de ONURLANMAZ → bir sonraki
		// ADMIN sayfa yükünde (non-cache HTML yanıt, LSWS başlığı okur) emit edilmek üzere işaretle.
		update_option( 'vst_ls_purge_pending', 1, false );
		if ( ! headers_sent() ) {
			@header( 'X-LiteSpeed-Purge: *', false ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
		}
		if ( function_exists( 'rocket_clean_domain' ) ) {
			rocket_clean_domain();
		}
		if ( function_exists( 'w3tc_flush_all' ) ) {
			w3tc_flush_all();
		}
		if ( function_exists( 'wp_cache_clear_cache' ) ) {
			wp_cache_clear_cache();
		}
	}

	/** Tek bir gönderinin (ürün/sayfa) cache'ini temizle — LiteSpeed + WP Rocket + W3TC + WP Super Cache + çekirdek. */
	public static function purge_post( $post_id ) {
		$post_id = (int) $post_id;
		if ( ! $post_id ) {
			return;
		}
		// Çekirdek nesne/sayfa cache'i + bunu dinleyen eklentiler (Nginx Helper, Cloudflare vb.) tetiklenir.
		if ( function_exists( 'clean_post_cache' ) ) {
			clean_post_cache( $post_id );
		}
		do_action( 'litespeed_purge_post', $post_id );
		$url = get_permalink( $post_id );
		if ( $url ) {
			do_action( 'litespeed_purge_url', $url );
		}
		// SUNUCU-seviyesi LSCache: DOĞRU sözdizimi = URL değil ETİKET (x-litespeed-tag: ...Po.<id>).
		// REST yanıtında çoğu LSWS purge başlığını yok sayar → admin yükünde emit edilmek üzere işaretle (yedek).
		if ( ! headers_sent() ) {
			@header( 'X-LiteSpeed-Purge: Po.' . $post_id, false ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
		}
		update_option( 'vst_ls_purge_pending', 1, false );
		if ( function_exists( 'rocket_clean_post' ) ) {
			rocket_clean_post( $post_id );
		}
		if ( function_exists( 'w3tc_flush_post' ) ) {
			w3tc_flush_post( $post_id );
		}
		if ( function_exists( 'wp_cache_post_change' ) ) {
			wp_cache_post_change( $post_id ); // WP Super Cache
		}
	}

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		// KESİN ÇÖZÜM: ürün detay sayfalarını LiteSpeed'de HİÇ cache'leme → fiyat/paket/başlık/renk pivoxml'den
		// güncellenince ANINDA yansır (bu sitede sunucu LSCache var, purge güvenilir değil). Diğer sayfalar cache'li kalır.
		add_action( 'template_redirect', array( $this, 'no_cache_dynamic' ), 1 );
		// Bekleyen tam-purge'ü ADMIN sayfa yükünde (non-cache HTML) emit et — REST yanıtındaki purge onurlanmadığında yedek.
		add_action( 'admin_init', array( $this, 'flush_pending_purge' ) );
	}

	/** Ürün detay sayfalarını cache'leme — her zaman taze fiyat/paket. */
	public function no_cache_dynamic() {
		if ( function_exists( 'is_product' ) && is_product() ) {
			// LiteSpeed WP EKLENTİSİ AKTİFSE doğru yol bu (ham başlığı eklenti ezer); e48_Po.<id> etiketleri = eklenti aktif.
			do_action( 'litespeed_control_set_nocache', 'velocity: dinamik ürün (fiyat/paket pivoxml-yönetimli)' );
			// Sunucu-seviyesi LSCache (eklenti yoksa) için ham başlık — yedek.
			if ( ! headers_sent() ) {
				@header( 'X-LiteSpeed-Cache-Control: no-cache' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			}
		}
	}

	/** Bekleyen tam-cache-purge işareti varsa admin yükünde X-LiteSpeed-Purge:* emit et (LSWS güvenilir okur). */
	public function flush_pending_purge() {
		// Eklenti güncellendiyse (sürüm değişti) mevcut cache'i bir kez tam temizle — güncelleme sonrası bayat kalmasın.
		if ( get_option( 'vst_cache_ver' ) !== VST_VERSION ) {
			update_option( 'vst_cache_ver', VST_VERSION, false );
			update_option( 'vst_ls_purge_pending', 1, false );
		}
		if ( get_option( 'vst_ls_purge_pending' ) && ! headers_sent() ) {
			@header( 'X-LiteSpeed-Purge: *', false ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			delete_option( 'vst_ls_purge_pending' );
		}
	}

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/purge',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'rest_purge' ),
				'permission_callback' => static function () {
					return current_user_can( 'manage_options' );
				},
			)
		);
	}

	/** POST /purge {post_id?} — verilirse o gönderi, verilmezse tümü. */
	public function rest_purge( WP_REST_Request $request ) {
		$post_id = (int) $request->get_param( 'post_id' );
		if ( $post_id ) {
			self::purge_post( $post_id );
		} else {
			self::purge_all();
		}
		return rest_ensure_response( array( 'ok' => true, 'scope' => $post_id ? 'post' : 'all' ) );
	}
}
