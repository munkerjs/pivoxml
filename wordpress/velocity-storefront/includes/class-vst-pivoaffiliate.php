<?php
/**
 * PivoAffiliate teması (affiliate inceleme sitesi; kendi başına çalışan tema ≥1.0.0) — PivoXML'den uzaktan yönetim.
 *
 * Doğrulama TEMANIN KENDİ fonksiyonlarıyla yapılır (pa_settings_update / pa_apply_package — yönetim ekranıyla aynı
 * temizleyici); bu sınıf yalnız REST kapısıdır. Tema etkin değilse uçlar 409 döner (kurulum /provision ile).
 *
 *   GET  /pivoaffiliate            → kurulu/etkin/sürüm + ayarlar + şema + metin anahtarları
 *   PUT  /pivoaffiliate/settings   → { values: { "tokens.primary": "#2c428b", "texts.pa_buy": "…", … } } (geçersiz → 400, hiçbir şey yazılmaz)
 *   POST /pivoaffiliate/apply      → { package, dry? } Mağaza Kurucu paketi (ayarlar + menüler + ana sayfa/blog sayfası)
 *   POST /pivoaffiliate/preview    → { ttl? } bakım modundaki siteyi gösteren süreli bağlantı
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_PivoAffiliate
 */
class VST_PivoAffiliate {

	const SLUG = 'pivoaffiliate';

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function permission() {
		return current_user_can( 'manage_options' );
	}

	/** Durum özeti — /status da kullanır. `standalone`: ana tema mı (≥1.0.0; eski sürüm Pivomart alt temasıydı). */
	public static function describe() {
		$theme = wp_get_theme( self::SLUG );
		return array(
			'installed'  => $theme->exists(),
			'active'     => self::SLUG === get_option( 'stylesheet' ),
			'version'    => $theme->exists() ? (string) $theme->get( 'Version' ) : null,
			'standalone' => $theme->exists() && '' === (string) $theme->get( 'Template' ),
			'api'        => function_exists( 'pa_apply_package' ),
		);
	}

	private function ready() {
		if ( self::SLUG !== get_option( 'stylesheet' ) || ! function_exists( 'pa_settings_update' ) || ! function_exists( 'pa_settings_schema' ) ) {
			return new WP_Error( 'vst_pa_inactive', 'PivoAffiliate teması (≥1.0.0) bu sitede etkin değil.', array( 'status' => 409 ) );
		}
		return true;
	}

	public function routes() {
		$p = array( $this, 'permission' );
		register_rest_route( VST_REST_NS, '/pivoaffiliate', array( 'methods' => 'GET', 'callback' => array( $this, 'get' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivoaffiliate/settings', array( 'methods' => 'PUT', 'callback' => array( $this, 'save' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivoaffiliate/apply', array( 'methods' => 'POST', 'callback' => array( $this, 'apply' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivoaffiliate/preview', array( 'methods' => 'POST', 'callback' => array( $this, 'preview' ), 'permission_callback' => $p ) );
	}

	public function get() {
		$base = self::describe();
		$ok   = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return rest_ensure_response( array_merge( $base, array( 'manageable' => false, 'reason' => $ok->get_error_message() ) ) );
		}
		$res = rest_ensure_response(
			array_merge(
				$base,
				array(
					'manageable' => true,
					'schema'     => pa_settings_schema(),
					'settings'   => pa_settings(),
					'text_keys'  => pa_text_keys(),
				)
			)
		);
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}

	public function save( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$values = $r->get_param( 'values' );
		if ( ! is_array( $values ) || ! $values ) {
			return new WP_Error( 'vst_pa_empty', 'Kaydedilecek değer yok.', array( 'status' => 400 ) );
		}
		$res = pa_settings_update( $values );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		if ( class_exists( 'VST_Cache' ) ) {
			VST_Cache::purge_all();
		}
		return rest_ensure_response( $res );
	}

	/** Paket önce tamamen doğrulanır; hata varsa (422) hiçbir şey yazılmaz. */
	public function apply( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		if ( ! function_exists( 'pa_apply_package' ) ) {
			return new WP_Error( 'vst_pa_builder', 'Bu PivoAffiliate sürümü Mağaza Kurucu paketini desteklemiyor.', array( 'status' => 409 ) );
		}
		$pkg = $r->get_param( 'package' );
		if ( ! is_array( $pkg ) ) {
			return new WP_Error( 'vst_pa_pkg', 'Paket (package) gerekli.', array( 'status' => 400 ) );
		}
		$res = pa_apply_package( $pkg, (bool) $r->get_param( 'dry' ) );
		if ( ! $res['ok'] ) {
			return new WP_REST_Response( $res, 422 );
		}
		if ( ! $res['dry'] && class_exists( 'VST_Cache' ) ) {
			VST_Cache::purge_all();
		}
		return rest_ensure_response( $res );
	}

	public function preview( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$ttl = (int) $r->get_param( 'ttl' );
		$ttl = $ttl > 0 ? $ttl : HOUR_IN_SECONDS;
		$tok = pa_preview_token_new( $ttl );
		return rest_ensure_response( array( 'url' => add_query_arg( 'pa_preview', $tok, home_url( '/' ) ), 'expires' => time() + max( 300, min( $ttl, DAY_IN_SECONDS ) ) ) );
	}
}
