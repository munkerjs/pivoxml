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
		// SUNUCU-seviyesi LSCache (WP eklentisi aktif olmasa da): yanıt başlığıyla tüm cache temizlenir.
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
			// KRİTİK: SUNUCU-seviyesi LSCache (WP eklentisi aktif OLMASA da) yalnız yanıt başlığıyla temizlenir.
			// do_action('litespeed_purge_*') eklenti yoksa hiçbir şey yapmaz → fiyat/paket/renk sayfada bayat kalır.
			if ( ! headers_sent() ) {
				$rel = wp_make_link_relative( $url ); // ör. /urun/xxx/
				if ( $rel ) {
					@header( 'X-LiteSpeed-Purge: public,' . $rel, false ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
				}
			}
		}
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
