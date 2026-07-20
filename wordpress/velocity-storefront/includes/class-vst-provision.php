<?php
/**
 * Provisioning — gerekli eklenti/tema stack'ini otomatik kurar/etkinleştirir.
 *
 * Çekirdek REST yalnız wordpress.org eklentisi kurabilir; tema kuramaz. Bu sınıf eklentinin
 * PHP tarafında WP Upgrader API'sini kullanarak TÜMÜNÜ kurar:
 *   - .org eklentileri: Elementor, SeoPress, Classic Editor (slug ile).
 *   - ProElements: SaaS'in verdiği ZIP URL'inden (.org'da yok).
 *   - Astra teması: .org'dan kurar (isteğe bağlı switch_theme ile aktive eder).
 *
 * Uçlar (velocity/v1):
 *   GET  /provision   → stack durumu (neler kurulu/aktif)
 *   POST /provision   → stack'i kur/etkinleştir {plugins?, proelements_zip?, theme?, switch_theme?}
 *
 * Yetki: install_plugins. Filesystem 'direct' bekler (kendi sunucularımızda öyle); DISALLOW_FILE_MODS kapalı olmalı.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Provision
 */
class VST_Provision {

	const THEME_SLUG = 'astra';

	/** wordpress.org eklenti slug'ları (dizin adı = slug varsayımı). WooCommerce temel; ilk sırada. @var string[] */
	private $wporg_plugins = array( 'woocommerce', 'elementor', 'wp-seopress', 'classic-editor' );

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function permission() {
		return current_user_can( 'install_plugins' );
	}

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/provision',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_state' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'do_provision' ),
					'permission_callback' => array( $this, 'permission' ),
				),
			)
		);
	}

	/** WP Upgrader + Filesystem API'lerini yükle. */
	private function load_upgrader() {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
		require_once ABSPATH . 'wp-admin/includes/theme.php';
		require_once ABSPATH . 'wp-admin/includes/theme-install.php';
		if ( ! class_exists( 'Automatic_Upgrader_Skin' ) ) {
			require_once ABSPATH . 'wp-admin/includes/class-automatic-upgrader-skin.php';
		}
	}

	/** Kurulu eklentiler içinde dizini eşleşen ana dosyayı bul (ör. 'elementor' → 'elementor/elementor.php'). */
	private function find_plugin_file_by_dir( $dir ) {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		foreach ( array_keys( get_plugins() ) as $file ) {
			if ( 0 === strpos( $file, $dir . '/' ) ) {
				return $file;
			}
		}
		return '';
	}

	/** Mevcut stack durumu — SaaS "kurmam gerekir mi" diye buraya bakar. */
	public function get_state() {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		$plugins = array();
		foreach ( $this->wporg_plugins as $slug ) {
			$file             = $this->find_plugin_file_by_dir( $slug );
			$plugins[ $slug ] = array(
				'installed' => (bool) $file,
				'active'    => $file ? is_plugin_active( $file ) : false,
			);
		}
		return rest_ensure_response(
			array(
				'plugins'          => $plugins,
				'elementor_pro'    => defined( 'ELEMENTOR_PRO_VERSION' ), // ProElements de bunu tanımlar
				'active_theme'     => get_option( 'template' ),
				'astra_installed'  => wp_get_theme( self::THEME_SLUG )->exists(),
			)
		);
	}

	/** Bir .org eklentisini kur (gerekirse) + etkinleştir. Idempotent. */
	private function ensure_plugin_from_slug( $slug ) {
		$file = $this->find_plugin_file_by_dir( $slug );
		if ( ! $file ) {
			$api = plugins_api( 'plugin_information', array( 'slug' => $slug, 'fields' => array( 'sections' => false ) ) );
			if ( is_wp_error( $api ) ) {
				return array( 'ok' => false, 'step' => 'api', 'error' => $api->get_error_message() );
			}
			$upgrader = new Plugin_Upgrader( new Automatic_Upgrader_Skin() );
			$res      = $upgrader->install( $api->download_link );
			if ( is_wp_error( $res ) ) {
				return array( 'ok' => false, 'step' => 'install', 'error' => $res->get_error_message() );
			}
			if ( ! $res ) {
				return array( 'ok' => false, 'step' => 'install', 'error' => 'install döndü: false' );
			}
			$file = $this->find_plugin_file_by_dir( $slug );
		}
		$activated = false;
		if ( $file && ! is_plugin_active( $file ) ) {
			$act = activate_plugin( $file );
			if ( is_wp_error( $act ) ) {
				return array( 'ok' => false, 'step' => 'activate', 'error' => $act->get_error_message(), 'file' => $file );
			}
			$activated = true;
		}
		return array( 'ok' => true, 'file' => $file, 'activated' => $activated );
	}

	/** Bir ZIP URL'inden eklenti kur (ProElements) + etkinleştir. Idempotent: zaten kuruluysa yeniden indirmez
	 *  (Upgrader "hedef klasör zaten var" ile patlardı) — yalnız etkinleştirir. */
	private function ensure_plugin_from_zip( $zip_url ) {
		// Gerçek Elementor Pro veya başka dizindeki ProElements zaten aktifse dokunma.
		if ( defined( 'ELEMENTOR_PRO_VERSION' ) ) {
			return array( 'ok' => true, 'already' => true );
		}
		// ProElements zaten kuruluysa (dizin: pro-elements) tekrar kurma; gerekiyorsa etkinleştir.
		$existing = $this->find_plugin_file_by_dir( 'pro-elements' );
		if ( $existing ) {
			if ( ! is_plugin_active( $existing ) ) {
				$act = activate_plugin( $existing );
				if ( is_wp_error( $act ) ) {
					return array( 'ok' => false, 'step' => 'activate', 'error' => $act->get_error_message(), 'file' => $existing );
				}
			}
			return array( 'ok' => true, 'file' => $existing, 'already' => true );
		}
		$upgrader = new Plugin_Upgrader( new Automatic_Upgrader_Skin() );
		$res      = $upgrader->install( $zip_url );
		if ( is_wp_error( $res ) ) {
			return array( 'ok' => false, 'step' => 'install', 'error' => $res->get_error_message() );
		}
		if ( ! $res ) {
			return array( 'ok' => false, 'step' => 'install', 'error' => 'install döndü: false' );
		}
		$file = $upgrader->plugin_info();
		if ( $file && ! is_plugin_active( $file ) ) {
			$act = activate_plugin( $file );
			if ( is_wp_error( $act ) ) {
				return array( 'ok' => false, 'step' => 'activate', 'error' => $act->get_error_message(), 'file' => $file );
			}
		}
		return array( 'ok' => true, 'file' => $file );
	}

	/** Astra temasını kur (gerekirse). switch_theme ayrı bayrağa bağlı (yıkıcı olmasın). */
	private function ensure_theme( $slug ) {
		if ( ! wp_get_theme( $slug )->exists() ) {
			$api = themes_api( 'theme_information', array( 'slug' => $slug, 'fields' => array( 'sections' => false ) ) );
			if ( is_wp_error( $api ) ) {
				return array( 'ok' => false, 'step' => 'api', 'error' => $api->get_error_message() );
			}
			$upgrader = new Theme_Upgrader( new Automatic_Upgrader_Skin() );
			$res      = $upgrader->install( $api->download_link );
			if ( is_wp_error( $res ) || ! $res ) {
				return array( 'ok' => false, 'step' => 'install', 'error' => is_wp_error( $res ) ? $res->get_error_message() : 'install döndü: false' );
			}
		}
		return array( 'ok' => true, 'installed' => true );
	}

	/** ProElements .org'da değil; proelements.org ana sayfasındaki güncel indirme linkini çöz. */
	private function resolve_proelements_url() {
		$resp = wp_remote_get( 'https://proelements.org/', array( 'timeout' => 20 ) );
		if ( ! is_wp_error( $resp ) ) {
			$body = wp_remote_retrieve_body( $resp );
			if ( preg_match( '#https://github\.com/proelements/proelements/releases/download/[^"\'\s]+/pro-elements\.zip#i', $body, $m ) ) {
				return $m[0];
			}
		}
		// Fallback (kullanıcı doğruladı; tasarım yıllardır sabit, yalnız sürüm değişir).
		return 'https://github.com/proelements/proelements/releases/download/v4.1.0/pro-elements.zip';
	}

	/**
	 * Tüm stack'i kur/etkinleştir — hem REST hem admin paneli buradan çağırır.
	 *
	 * @param array $args plugins[], proelements_zip, skip_proelements, theme, switch_theme
	 * @return array Sonuçlar.
	 */
	public function provision_all( array $args = array() ) {
		// Birden çok indirme + kurulum sync'te uzun sürer; timeout riskini azalt.
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 300 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		$this->load_upgrader();
		$results = array( 'plugins' => array() );

		$plugins = ( ! empty( $args['plugins'] ) && is_array( $args['plugins'] ) ) ? $args['plugins'] : $this->wporg_plugins;
		foreach ( $plugins as $slug ) {
			$slug = sanitize_key( $slug );
			if ( ! in_array( $slug, $this->wporg_plugins, true ) ) {
				continue; // yalnız izinli .org slug'ları
			}
			$results['plugins'][ $slug ] = $this->ensure_plugin_from_slug( $slug );
		}

		// ProElements: URL verildiyse onu; yoksa otomatik çöz (Elementor'dan SONRA).
		$pro_zip = isset( $args['proelements_zip'] ) ? esc_url_raw( (string) $args['proelements_zip'] ) : '';
		if ( '' === $pro_zip && empty( $args['skip_proelements'] ) ) {
			$pro_zip = $this->resolve_proelements_url();
		}
		if ( '' !== $pro_zip ) {
			$results['proelements'] = $this->ensure_plugin_from_zip( $pro_zip );
		}

		$theme = isset( $args['theme'] ) ? sanitize_key( (string) $args['theme'] ) : '';
		if ( '' === $theme ) {
			$theme = self::THEME_SLUG;
		}
		$results['theme'] = $this->ensure_theme( $theme );
		if ( ! empty( $args['switch_theme'] ) && wp_get_theme( $theme )->exists() ) {
			switch_theme( $theme );
			$results['theme']['switched'] = true;
		}

		// Kalıcı bağlantılar 'Plain' ise güzel URL'lere geç (yeni sitede /magaza vb. 404 olmasın).
		if ( '' === trim( (string) get_option( 'permalink_structure' ) ) ) {
			global $wp_rewrite;
			update_option( 'permalink_structure', '/%postname%/' );
			if ( $wp_rewrite instanceof WP_Rewrite ) {
				$wp_rewrite->set_permalink_structure( '/%postname%/' );
				$wp_rewrite->flush_rules( false );
			}
			$results['permalinks'] = true;
		}

		// WooCommerce kurulduysa sepet/checkout sayfalarını klasik shortcode yap (blok yerine) —
		// yalnız force_classic açıkken (varsayılan açık); kapalıysa kullanıcı bloğu tercih etmiştir.
		if ( class_exists( 'VST_Templates' ) ) {
			$plugin = VST_Plugin::instance();
			$fc     = ( $plugin && $plugin->settings ) ? $plugin->settings->get( 'force_classic' ) : true;
			if ( null === $fc || $fc ) {
				VST_Templates::ensure_classic_pages();
			}
		}
		if ( class_exists( 'VST_Cache' ) ) {
			VST_Cache::purge_all();
		}
		return $results;
	}

	/** REST: /provision. */
	public function do_provision( WP_REST_Request $request ) {
		$results = $this->provision_all(
			array(
				'plugins'          => $request->get_param( 'plugins' ),
				'proelements_zip'  => $request->get_param( 'proelements_zip' ),
				'skip_proelements' => $request->get_param( 'skip_proelements' ),
				'theme'            => $request->get_param( 'theme' ),
				'switch_theme'     => $request->get_param( 'switch_theme' ),
			)
		);
		return rest_ensure_response( array( 'ok' => true, 'results' => $results ) );
	}
}
