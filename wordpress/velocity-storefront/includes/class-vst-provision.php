<?php
/**
 * Provisioning — gerekli eklenti/tema stack'ini otomatik kurar/etkinleştirir.
 *
 * Çekirdek REST yalnız wordpress.org eklentisi kurabilir; tema kuramaz. Bu sınıf eklentinin
 * PHP tarafında WP Upgrader API'sini kullanarak TÜMÜNÜ kurar:
 *   - .org eklentileri: Elementor, SeoPress, Classic Editor (slug ile).
 *   - ProElements: SaaS'in verdiği ZIP URL'inden (.org'da yok).
 *   - Tema: Velocity teması SaaS'in verdiği ZIP URL'inden (theme_zip), veya .org slug'ından (Astra).
 *     İsteğe bağlı switch_theme ile aktive edilir.
 *
 * Uçlar (velocity/v1):
 *   GET  /provision   → stack durumu (neler kurulu/aktif)
 *   POST /provision   → stack'i kur/etkinleştir {plugins?, proelements_zip?, theme?, theme_zip?, theme_version?, switch_theme?}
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

	/** Kendi temamızın dizin adı (SaaS zip'ten kurar; .org'da yoktur). */
	const VT_SLUG = 'velocity-theme';

	/** ZIP'ten kurulabilen kendi temalarımız (Velocity + Pivomart + PivoAffiliate). */
	const OWN_THEMES = array( 'velocity-theme', 'pivomart', 'pivoaffiliate' );

	/** Tema takası "niyet kaydı" — yarıda kalan güncellemeyi kurtarmak için (bkz. maybe_recover_theme). */
	const SWAP_OPTION = 'vst_theme_swap';

	/** Kendi eklentimizin dizin adı (SaaS zip'ten kendini günceller). */
	const VS_PLUGIN_SLUG = 'velocity-storefront';

	/** Eklenti (kendini) takas niyet kaydı — bkz. maybe_recover_plugin. */
	const SWAP_PLUGIN_OPTION = 'vst_plugin_swap';

	/** wordpress.org eklenti slug'ları (dizin adı = slug varsayımı). WooCommerce temel; ilk sırada. @var string[] */
	private $wporg_plugins = array( 'woocommerce', 'elementor', 'wp-seopress', 'classic-editor' );

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		// Tema dosyaları yüklenmeden önce: yarıda kalmış bir tema takası varsa siteyi kurtar.
		add_action( 'setup_theme', array( $this, 'maybe_recover_theme' ), 0 );
		// Eklenti (kendini) güncellemesi yarıda kaldıysa toparla. 'init'te (plugins_loaded'DAN SONRA çalışır) —
		// bu kancayı plugins_loaded@10 İÇİNDEN ekliyoruz; aynı kancaya prio 0 eklemek çalışmazdı (işaretçi geçmiş olur).
		add_action( 'init', array( $this, 'maybe_recover_plugin' ), 0 );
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
		// Hafif güncelleme: SADECE Velocity eklentisi + teması en son sürüme (tam stack provision DEĞİL).
		register_rest_route(
			VST_REST_NS,
			'/self-update',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'do_self_update' ),
				'permission_callback' => array( $this, 'permission' ),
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
		$vt = wp_get_theme( self::VT_SLUG );
		return rest_ensure_response(
			array(
				'plugins'          => $plugins,
				'elementor_pro'    => defined( 'ELEMENTOR_PRO_VERSION' ), // ProElements de bunu tanımlar
				'active_theme'     => get_option( 'template' ),
				'astra_installed'  => wp_get_theme( self::THEME_SLUG )->exists(),
				'velocity_theme'   => array(
					'installed' => $vt->exists(),
					'version'   => $vt->exists() ? (string) $vt->get( 'Version' ) : '',
					'active'    => self::VT_SLUG === get_option( 'template' ),
				),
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

	/**
	 * Temayı bir ZIP URL'inden kur/güncelle (Velocity teması — .org'da yok).
	 *
	 * NEDEN Theme_Upgrader KULLANILMIYOR:
	 *   - `Theme_Upgrader::install()` yalnız `overwrite_package` argümanını okur ve onu
	 *     `clear_destination`a çevirir; varsayılan false + `abort_if_destination_exists` true
	 *     olduğundan dizin doluyken HER ZAMAN WP_Error('folder_exists') döner → GÜNCELLEME YAPILAMAZ.
	 *   - `overwrite_package => true` ise canlı temayı ÖNCE SİLİP sonra kopyalar; install() yolunda
	 *     çekirdeğin geri-alma kaydı (temp_backup) kurulmadığı için kopyalama yarıda kalırsa
	 *     müşterinin sitesi temasız kalır (beyaz ekran).
	 *   - `Theme_Upgrader::upgrade()`in geri alması yalnız WP 6.3+ ve yalnız `shutdown` çalışırsa
	 *     devreye girer (OOM/SIGKILL'de girmez); ayrıca bakım modu açar.
	 *
	 * BUNUN YERİNE: indir → tema kökünde nokta-önekli geçici dizine aç → DOĞRULA → tek yıkıcı adım
	 * olarak aynı dizinde iki rename ile takas et. Rename atomiktir; herhangi bir hata anında geri
	 * alınır. Yine de süreç tam ortada ölürse `maybe_recover_theme()` bir sonraki istekte toparlar.
	 *
	 * @param string $zip_url https ZIP adresi (SaaS servis eder).
	 * @param string $slug    Beklenen tema dizini (ZIP kökündeki klasör adı da bu olmalı).
	 * @param string $version SaaS'teki sürüm (boşsa yalnız "kurulu değilse kur").
	 */
	private function ensure_theme_from_zip( $zip_url, $slug, $version, $sha256 = '' ) {
		if ( ! preg_match( '#^https://#i', $zip_url ) ) {
			return array( 'ok' => false, 'step' => 'url', 'error' => 'theme_zip https olmalı' );
		}
		$slug = sanitize_key( $slug );
		if ( '' === $slug ) {
			return array( 'ok' => false, 'step' => 'url', 'error' => 'tema slug boş' );
		}
		$theme   = wp_get_theme( $slug );
		$current = $theme->exists() ? (string) $theme->get( 'Version' ) : '';
		if ( '' !== $current && ( '' === $version || version_compare( $current, $version, '>=' ) ) ) {
			return array( 'ok' => true, 'already' => true, 'version' => $current );
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		if ( 'direct' !== get_filesystem_method() ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'dosya sistemi "direct" değil (FTP kimlik bilgisi gerekiyor)' );
		}
		if ( ! WP_Filesystem() ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'WP_Filesystem başlatılamadı' );
		}
		global $wp_filesystem;
		$root = untrailingslashit( get_theme_root() );
		if ( ! $wp_filesystem->is_writable( $root ) ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'tema dizini yazılabilir değil: ' . $root );
		}
		$this->cleanup_stale_dirs( $root );

		// 1) İndir (canlı temaya dokunmaz).
		$tmp = download_url( $zip_url, 180 );
		if ( is_wp_error( $tmp ) ) {
			return array( 'ok' => false, 'step' => 'download', 'error' => $tmp->get_error_message() );
		}
		$bad = self::verify_sha256( $tmp, $sha256 );
		if ( $bad ) {
			wp_delete_file( $tmp );
			return array( 'ok' => false, 'step' => 'verify', 'error' => $bad );
		}

		// 2) Tema kökünde nokta-önekli geçici dizine aç. Nokta ile başlayan dizinler tema taramasında
		//    atlanır (çekirdek) → "bozuk tema" uyarısı çıkmaz; ayrıca hedefle KESİN aynı dosya sistemi.
		$suffix = time() . '-' . wp_generate_password( 6, false, false );
		$stage  = $root . '/.vst-stage-' . $suffix;
		$unzip  = unzip_file( $tmp, $stage );
		wp_delete_file( $tmp );
		if ( is_wp_error( $unzip ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'unzip', 'error' => $unzip->get_error_message() );
		}

		// 3) Doğrula: ZIP kökündeki klasör TAM olarak slug olmalı — farklıysa tema başka bir dizine
		//    kurulur, theme_mod'lar (custom_logo dahil) sessizce kaybolurdu.
		$src = $stage . '/' . $slug;
		if ( ! $wp_filesystem->exists( $src . '/style.css' ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'verify', 'error' => sprintf( 'ZIP kökünde "%s/style.css" yok', $slug ) );
		}
		$data = get_file_data( $src . '/style.css', array( 'name' => 'Theme Name', 'version' => 'Version', 'template' => 'Template' ) );
		if ( empty( $data['name'] ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'verify', 'error' => 'style.css tema başlığı taşımıyor' );
		}
		$parent = sanitize_key( (string) $data['template'] );
		if ( '' !== $parent && $parent !== $slug ) {
			// Alt tema (ör. PivoAffiliate → Pivomart): index.php'si OLMAZ, ana temanınkini kullanır. Bunun yerine ana tema
			// kurulu mu bak — değilse WordPress alt temayı "bozuk" sayar ve etkinleştirilen site beyaz sayfa olur.
			if ( ! wp_get_theme( $parent )->exists() ) {
				$wp_filesystem->delete( $stage, true );
				return array( 'ok' => false, 'step' => 'verify', 'error' => sprintf( 'alt tema: ana tema "%s" kurulu değil', $parent ) );
			}
		} elseif ( ! $wp_filesystem->exists( $src . '/index.php' ) && ! $wp_filesystem->exists( $src . '/templates/index.html' ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'verify', 'error' => 'geçersiz tema: index.php yok' );
		}

		// 4) Takas — TEK yıkıcı adım. Niyeti önce kaydet: süreç ortada ölürse maybe_recover_theme()
		//    bir sonraki istekte dizini geri koyar.
		$dest     = $root . '/' . $slug;
		$rollback = $root . '/.vst-old-' . $suffix;
		update_option(
			self::SWAP_OPTION,
			array( 'slug' => $slug, 'dest' => $dest, 'rollback' => $rollback, 'stage' => $stage, 'time' => time() ),
			true
		);
		if ( '' !== $current && ! $wp_filesystem->move( $dest, $rollback, true ) ) {
			delete_option( self::SWAP_OPTION );
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'swap', 'error' => 'mevcut tema dizini yeniden adlandırılamadı' );
		}
		if ( ! $wp_filesystem->move( $src, $dest, true ) ) {
			if ( '' !== $current ) {
				$wp_filesystem->move( $rollback, $dest, true ); // eskisini anında geri koy
			}
			delete_option( self::SWAP_OPTION );
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'swap', 'error' => 'yeni tema dizini yerine taşınamadı (eski tema geri yüklendi)' );
		}
		delete_option( self::SWAP_OPTION );

		// 5) Temizlik + önbellek.
		$wp_filesystem->delete( $rollback, true );
		$wp_filesystem->delete( $stage, true );
		if ( function_exists( 'wp_opcache_invalidate_directory' ) ) {
			wp_opcache_invalidate_directory( $dest );
		}
		wp_clean_themes_cache();

		$after = wp_get_theme( $slug );
		if ( ! $after->exists() ) {
			return array( 'ok' => false, 'step' => 'verify', 'error' => sprintf( 'takas sonrası "%s" teması okunamadı', $slug ) );
		}
		return array(
			'ok'        => true,
			'installed' => true,
			'version'   => (string) $after->get( 'Version' ),
			'updated'   => '' !== $current,
		);
	}

	/** Yarıda kalmış eski çalışmalardan artakalan geçici dizinleri temizle (1 günden eski). */
	private function cleanup_stale_dirs( $root ) {
		global $wp_filesystem;
		$list = $wp_filesystem->dirlist( $root );
		if ( ! is_array( $list ) ) {
			return;
		}
		foreach ( $list as $name => $item ) {
			if ( 0 !== strpos( $name, '.vst-stage-' ) && 0 !== strpos( $name, '.vst-old-' ) ) {
				continue;
			}
			// Yaşı yalnız dosya sisteminden okuyoruz; okunamıyorsa DOKUNMUYORUZ — eşzamanlı bir
			// çalışmanın hazırlık dizinini silmek, o kurulumu ortasında bozardı.
			$ts = isset( $item['lastmodunix'] ) ? (int) $item['lastmodunix'] : 0;
			if ( ! $ts || ( time() - $ts ) < DAY_IN_SECONDS ) {
				continue;
			}
			$wp_filesystem->delete( $root . '/' . $name, true );
		}
	}

	/**
	 * Kurtarma nöbetçisi — tema takası süreç ortada öldüğü için yarım kaldıysa siteyi ayağa kaldırır.
	 *
	 * `setup_theme` üzerinde ve tema dosyaları yüklenmeden ÖNCE çalışır. Normalde option hiç yoktur
	 * (yalnız takas anında birkaç mikro-saniye) → maliyeti sıfıra yakındır.
	 */
	public function maybe_recover_theme() {
		$s = get_option( self::SWAP_OPTION );
		if ( ! is_array( $s ) || empty( $s['dest'] ) || empty( $s['slug'] ) ) {
			return;
		}
		// Devam eden bir takas olabilir; yalnız açıkça eskimişse müdahale et.
		if ( ! empty( $s['time'] ) && ( time() - (int) $s['time'] ) < 5 * MINUTE_IN_SECONDS ) {
			return;
		}
		if ( file_exists( $s['dest'] . '/style.css' ) ) {
			delete_option( self::SWAP_OPTION ); // takas aslında tamamlanmış
			return;
		}
		// Eski dizini geri koy; yoksa yeni (hazırlanmış) dizini kullan. Hedefte YARIM KALMIŞ bir dizin
		// duruyor olabilir (move() üzerine-yazarken özyineli siler); rename dolu dizine yazamayacağı
		// için önce onu temizliyoruz.
		if ( is_dir( $s['dest'] ) ) {
			$this->rmdir_recursive( $s['dest'] );
		}
		if ( ! empty( $s['rollback'] ) && file_exists( $s['rollback'] . '/style.css' ) ) {
			@rename( $s['rollback'], $s['dest'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		} elseif ( ! empty( $s['stage'] ) && file_exists( $s['stage'] . '/' . $s['slug'] . '/style.css' ) ) {
			@rename( $s['stage'] . '/' . $s['slug'], $s['dest'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}

		if ( file_exists( $s['dest'] . '/style.css' ) ) {
			delete_option( self::SWAP_OPTION );
			return;
		}

		// Hiçbiri kurtarılamadı. Bu tema aktifse beyaz ekran yerine ÇALIŞAN bir temaya dön.
		// DİKKAT: WP_DEFAULT_THEME burada HENÜZ TANIMLI DEĞİL — çekirdek onu wp_templating_constants()
		// içinde, `setup_theme` kancasından SONRA tanımlar. Bu yüzden çekirdeğin kendi yardımcısını
		// (validate_current_theme() de bunu kullanır) ve son çare olarak kurulu herhangi bir temayı seçeriz.
		if ( get_option( 'stylesheet' ) === $s['slug'] ) {
			$fallback = '';
			if ( method_exists( 'WP_Theme', 'get_core_default_theme' ) ) {
				$core = WP_Theme::get_core_default_theme();
				if ( $core ) {
					$fallback = $core->get_stylesheet();
				}
			}
			if ( ! $fallback ) {
				foreach ( wp_get_themes() as $stylesheet => $t ) {
					if ( $stylesheet !== $s['slug'] && $t->exists() ) {
						$fallback = $stylesheet;
						break;
					}
				}
			}
			if ( $fallback ) {
				switch_theme( $fallback );
				delete_option( self::SWAP_OPTION );
			}
			// Yedek tema de yoksa niyet kaydını SİLMİYORUZ: bir sonraki istek yeniden denesin
			// (dosyalar el ile yerine konursa kendiliğinden toparlanır).
			return;
		}
		delete_option( self::SWAP_OPTION );
	}

	/** Yarım kalmış dizini sil (kurtarma yolunda WP_Filesystem başlatılmamış olabilir). */
	private function rmdir_recursive( $dir ) {
		if ( ! is_dir( $dir ) ) {
			return;
		}
		$items = scandir( $dir );
		if ( false === $items ) {
			return;
		}
		foreach ( $items as $item ) {
			if ( '.' === $item || '..' === $item ) {
				continue;
			}
			$path = $dir . '/' . $item;
			if ( is_dir( $path ) && ! is_link( $path ) ) {
				$this->rmdir_recursive( $path );
			} else {
				@unlink( $path ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
			}
		}
		@rmdir( $dir ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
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
		// Yalnız ProElements'in resmi GitHub sürümleri (rastgele bir ZIP etkinleştirilmesin).
		if ( '' !== $pro_zip && ! preg_match( '#^https://github\.com/proelements/proelements/releases/download/#i', $pro_zip ) ) {
			$pro_zip = '';
		}
		if ( '' === $pro_zip && empty( $args['skip_proelements'] ) ) {
			$pro_zip = $this->resolve_proelements_url();
		}
		if ( '' !== $pro_zip ) {
			$results['proelements'] = $this->ensure_plugin_from_zip( $pro_zip );
		}

		// Tema: theme_zip verildiyse ZIP'ten (Velocity teması), yoksa .org slug'ından (Astra).
		$theme_zip = isset( $args['theme_zip'] ) ? esc_url_raw( (string) $args['theme_zip'] ) : '';
		$theme     = isset( $args['theme'] ) ? sanitize_key( (string) $args['theme'] ) : '';
		if ( '' === $theme ) {
			$theme = '' !== $theme_zip ? self::VT_SLUG : self::THEME_SLUG;
		}
		if ( '' !== $theme_zip ) {
			$version          = isset( $args['theme_version'] ) ? sanitize_text_field( (string) $args['theme_version'] ) : '';
			$sha              = isset( $args['theme_sha256'] ) ? (string) $args['theme_sha256'] : '';
			$results['theme'] = $this->ensure_theme_from_zip( $theme_zip, $theme, $version, $sha );
		} else {
			$results['theme'] = $this->ensure_theme( $theme );
		}
		// Kurulum başarısızsa AKTİF temaya dokunma (yoksa site bozuk temaya geçerdi).
		if ( ! empty( $args['switch_theme'] ) && ! empty( $results['theme']['ok'] ) && wp_get_theme( $theme )->exists() ) {
			if ( get_option( 'template' ) !== $theme ) {
				switch_theme( $theme );
			}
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
				'theme_zip'        => $request->get_param( 'theme_zip' ),
				'theme_version'    => $request->get_param( 'theme_version' ),
				'theme_sha256'     => $request->get_param( 'theme_sha256' ),
				'switch_theme'     => $request->get_param( 'switch_theme' ),
			)
		);
		// `ok` GERÇEK sonuçtan türetilir: eskiden sabit true idi ve tema/eklenti kurulumu patlasa
		// bile SaaS adımı yeşil gösteriyordu (kullanıcı temasız siteyi "kuruldu" sanıyordu).
		$errors = array();
		if ( isset( $results['theme']['ok'] ) && ! $results['theme']['ok'] ) {
			$errors['theme'] = isset( $results['theme']['error'] ) ? (string) $results['theme']['error'] : 'tema kurulamadı';
		}
		foreach ( (array) $results['plugins'] as $slug => $r ) {
			if ( empty( $r['ok'] ) ) {
				$errors[ $slug ] = isset( $r['error'] ) ? (string) $r['error'] : 'kurulamadı';
			}
		}
		if ( isset( $results['proelements']['ok'] ) && ! $results['proelements']['ok'] ) {
			$errors['proelements'] = isset( $results['proelements']['error'] ) ? (string) $results['proelements']['error'] : 'kurulamadı';
		}
		return rest_ensure_response(
			array(
				'ok'      => empty( $errors ),
				'errors'  => $errors,
				'results' => $results,
			)
		);
	}

	/**
	 * İndirilen ZIP'in SHA-256 özeti SaaS'in gönderdiğiyle aynı mı? Özet verilmediyse (eski panel) kontrol atlanır.
	 * Bozuk/yarım indirme ya da yolda değiştirilmiş paket canlı dosyalara hiç dokunmadan reddedilir.
	 *
	 * @return string Hata mesajı; sorun yoksa ''.
	 */
	private static function verify_sha256( $file, $sha256 ) {
		$sha256 = strtolower( trim( (string) $sha256 ) );
		if ( '' === $sha256 ) {
			return '';
		}
		if ( ! preg_match( '/^[0-9a-f]{64}$/', $sha256 ) ) {
			return 'geçersiz sha256';
		}
		$got = hash_file( 'sha256', $file );
		return ( $got && hash_equals( $sha256, $got ) ) ? '' : 'ZIP bütünlük kontrolü başarısız (sha256 uyuşmuyor)';
	}

	/** REST: /self-update — SADECE Velocity eklentisi + teması en son sürüme (sürüm-kapılı, idempotent). */
	public function do_self_update( WP_REST_Request $request ) {
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 300 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		// Eşzamanlı iki self-update AYNI dizinlerde takas yapmasın (yarış → kayıp dizin riski). Kısa kilit; çökse 5dk'da düşer.
		if ( get_transient( 'vst_self_update_lock' ) ) {
			return rest_ensure_response( array( 'ok' => true, 'skipped' => true, 'reason' => 'zaten çalışıyor' ) );
		}
		set_transient( 'vst_self_update_lock', 1, 5 * MINUTE_IN_SECONDS );
		$this->load_upgrader();
		$results = array();

		// ÖNCE tema (eklenti kodu yüklüyken güvenli). Eklenti (kendini) takası EN SON — sonrasında bu istekte
		// hiç yeni eklenti dosyası yüklenmez; yeni kod bir SONRAKİ istekte devreye girer.
		$theme_zip = esc_url_raw( (string) $request->get_param( 'theme_zip' ) );
		if ( '' !== $theme_zip ) {
			$tv = sanitize_text_field( (string) $request->get_param( 'theme_version' ) );
			// Yalnız bizim temalarımız: Velocity (varsayılan), Pivomart ya da PivoAffiliate. Başka slug'a ZIP yazılmaz.
			$ts               = sanitize_key( (string) $request->get_param( 'theme_slug' ) );
			$ts               = in_array( $ts, self::OWN_THEMES, true ) ? $ts : self::VT_SLUG;
			$results['theme'] = $this->ensure_theme_from_zip( $theme_zip, $ts, $tv, (string) $request->get_param( 'theme_sha256' ) );
			// İsteğe bağlı etkinleştirme (Pivomart'a geçiş): yalnız kurulum başarılıysa, açık bayrakla.
			if ( ! empty( $results['theme']['ok'] ) && $request->get_param( 'switch_theme' ) && wp_get_theme( $ts )->exists() && get_option( 'template' ) !== $ts ) {
				switch_theme( $ts );
				$results['theme']['switched'] = true;
			}
		}

		$plugin_zip = esc_url_raw( (string) $request->get_param( 'plugin_zip' ) );
		if ( '' !== $plugin_zip ) {
			$pv                = sanitize_text_field( (string) $request->get_param( 'plugin_version' ) );
			$results['plugin'] = $this->ensure_self_plugin_from_zip( $plugin_zip, self::VS_PLUGIN_SLUG, $pv, (string) $request->get_param( 'plugin_sha256' ) );
		}

		// NOT: eklenti dosyaları takas edildiyse bu istek ESKİ kodla biter; yeni kod BİR SONRAKİ istekte yüklenir.
		$errors = array();
		foreach ( $results as $k => $r ) {
			if ( empty( $r['ok'] ) ) {
				$errors[ $k ] = isset( $r['error'] ) ? (string) $r['error'] : 'güncellenemedi';
			}
		}
		delete_transient( 'vst_self_update_lock' );
		return rest_ensure_response( array( 'ok' => empty( $errors ), 'errors' => $errors, 'results' => $results ) );
	}

	/**
	 * Velocity eklentisini bir ZIP URL'inden GÜNCELLE (kendini) — tema takas deseninin birebir eşi.
	 *
	 * NEDEN atomik takas: Plugin_Upgrader::install() dolu dizinde patlar; overwrite ise ÖNCE siler →
	 * kopyalama yarıda kalırsa eklenti kaybolur. Bunun yerine: indir → nokta-önekli geçici dizine aç →
	 * DOĞRULA → aynı dizinde iki rename ile takas et (yıkıcı pencere mikro-saniye). Dizin adı sabit
	 * ('velocity-storefront') kaldığı için active_plugins kaydı geçerli kalır → yeniden etkinleştirme gerekmez.
	 *
	 * @param string $zip_url https ZIP adresi (SaaS servis eder).
	 * @param string $slug    Beklenen eklenti dizini = ZIP kökündeki klasör.
	 * @param string $version SaaS'teki sürüm (boşsa yalnız kurulu değilse; doluysa sürüm-kapılı).
	 */
	private function ensure_self_plugin_from_zip( $zip_url, $slug, $version, $sha256 = '' ) {
		if ( ! preg_match( '#^https://#i', $zip_url ) ) {
			return array( 'ok' => false, 'step' => 'url', 'error' => 'plugin_zip https olmalı' );
		}
		$slug = sanitize_key( $slug );
		if ( '' === $slug ) {
			return array( 'ok' => false, 'step' => 'url', 'error' => 'eklenti slug boş' );
		}
		// Mevcut = ÇALIŞAN eklenti sürümü (VST_VERSION). İstek yeni DEĞİLSE dokunma (idempotent, no-op).
		$current = defined( 'VST_VERSION' ) ? (string) VST_VERSION : '';
		if ( '' !== $current && '' !== $version && version_compare( $current, $version, '>=' ) ) {
			return array( 'ok' => true, 'already' => true, 'version' => $current );
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		if ( 'direct' !== get_filesystem_method() ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'dosya sistemi "direct" değil (FTP kimlik bilgisi gerekiyor)' );
		}
		if ( ! WP_Filesystem() ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'WP_Filesystem başlatılamadı' );
		}
		global $wp_filesystem;
		$root = untrailingslashit( WP_PLUGIN_DIR );
		if ( ! $wp_filesystem->is_writable( $root ) ) {
			return array( 'ok' => false, 'step' => 'filesystem', 'error' => 'eklenti dizini yazılabilir değil: ' . $root );
		}
		$this->cleanup_stale_dirs( $root );

		// 1) İndir (canlı eklentiye dokunmaz).
		$tmp = download_url( $zip_url, 180 );
		if ( is_wp_error( $tmp ) ) {
			return array( 'ok' => false, 'step' => 'download', 'error' => $tmp->get_error_message() );
		}
		$bad = self::verify_sha256( $tmp, $sha256 );
		if ( $bad ) {
			wp_delete_file( $tmp );
			return array( 'ok' => false, 'step' => 'verify', 'error' => $bad );
		}
		// 2) Eklenti kökünde nokta-önekli geçici dizine aç (get_plugins() '.' ile başlayan dizinleri atlar → "bozuk eklenti" uyarısı çıkmaz).
		$suffix = time() . '-' . wp_generate_password( 6, false, false );
		$stage  = $root . '/.vst-stage-' . $suffix;
		$unzip  = unzip_file( $tmp, $stage );
		wp_delete_file( $tmp );
		if ( is_wp_error( $unzip ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'unzip', 'error' => $unzip->get_error_message() );
		}
		// 3) Doğrula: ZIP kökündeki klasör TAM olarak slug + ana dosya + eklenti başlığı olmalı.
		$src  = $stage . '/' . $slug;
		$main = $src . '/' . $slug . '.php';
		if ( ! $wp_filesystem->exists( $main ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'verify', 'error' => sprintf( 'ZIP kökünde "%1$s/%1$s.php" yok', $slug ) );
		}
		$data = get_file_data( $main, array( 'name' => 'Plugin Name', 'version' => 'Version' ) );
		if ( empty( $data['name'] ) ) {
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'verify', 'error' => 'ana dosya eklenti başlığı taşımıyor' );
		}

		// 4) Takas — TEK yıkıcı adım (iki rename). Niyeti önce kaydet → maybe_recover_plugin toparlar.
		$dest        = $root . '/' . $slug;
		$rollback    = $root . '/.vst-old-' . $suffix;
		$has_current = $wp_filesystem->exists( $dest );
		update_option(
			self::SWAP_PLUGIN_OPTION,
			array( 'slug' => $slug, 'dest' => $dest, 'rollback' => $rollback, 'stage' => $stage, 'time' => time() ),
			true
		);
		if ( $has_current && ! $wp_filesystem->move( $dest, $rollback, true ) ) {
			delete_option( self::SWAP_PLUGIN_OPTION );
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'swap', 'error' => 'mevcut eklenti dizini yeniden adlandırılamadı' );
		}
		if ( ! $wp_filesystem->move( $src, $dest, true ) ) {
			if ( $has_current ) {
				$wp_filesystem->move( $rollback, $dest, true ); // eskisini anında geri koy
			}
			delete_option( self::SWAP_PLUGIN_OPTION );
			$wp_filesystem->delete( $stage, true );
			return array( 'ok' => false, 'step' => 'swap', 'error' => 'yeni eklenti dizini yerine taşınamadı (eski eklenti geri yüklendi)' );
		}
		delete_option( self::SWAP_PLUGIN_OPTION );

		// 5) Temizlik + opcache/eklenti önbelleği.
		$wp_filesystem->delete( $rollback, true );
		$wp_filesystem->delete( $stage, true );
		if ( function_exists( 'wp_opcache_invalidate_directory' ) ) {
			wp_opcache_invalidate_directory( $dest );
		}
		if ( function_exists( 'wp_clean_plugins_cache' ) ) {
			wp_clean_plugins_cache( false );
		}
		return array( 'ok' => true, 'installed' => true, 'version' => (string) $data['version'], 'updated' => $has_current );
	}

	/**
	 * Yarıda kalmış eklenti takasını topARla. plugins_loaded'da çalışır → eklenti YÜKLENEBİLMİŞ demektir
	 * (dest çoğunlukla tamam); bu yüzden genelde yalnız niyet kaydını temizler. (Dest tamamen kayıpsa eklenti
	 * hiç yüklenmez ve bu kod çalışmaz — o mikro-saniyelik pencere için yönetici zip'i yeniden yükler.)
	 */
	public function maybe_recover_plugin() {
		$s = get_option( self::SWAP_PLUGIN_OPTION );
		if ( ! is_array( $s ) || empty( $s['dest'] ) || empty( $s['slug'] ) ) {
			return;
		}
		// Devam eden bir takas olabilir; yalnız açıkça eskimişse müdahale et.
		if ( ! empty( $s['time'] ) && ( time() - (int) $s['time'] ) < 5 * MINUTE_IN_SECONDS ) {
			return;
		}
		$main = $s['dest'] . '/' . $s['slug'] . '.php';
		if ( file_exists( $main ) ) {
			delete_option( self::SWAP_PLUGIN_OPTION ); // takas aslında tamamlanmış
			return;
		}
		// Hedefte yarım kalmış dizin duruyorsa temizle (rename dolu dizine yazamaz).
		if ( is_dir( $s['dest'] ) ) {
			$this->rmdir_recursive( $s['dest'] );
		}
		if ( ! empty( $s['rollback'] ) && file_exists( $s['rollback'] . '/' . $s['slug'] . '.php' ) ) {
			@rename( $s['rollback'], $s['dest'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		} elseif ( ! empty( $s['stage'] ) && file_exists( $s['stage'] . '/' . $s['slug'] . '/' . $s['slug'] . '.php' ) ) {
			@rename( $s['stage'] . '/' . $s['slug'], $s['dest'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		if ( file_exists( $main ) ) {
			delete_option( self::SWAP_PLUGIN_OPTION );
		}
		// Toparlanamadıysa niyet kaydını BIRAK: sonraki istek yeniden dener (dosyalar el ile de konabilir).
	}
}
