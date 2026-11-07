<?php
/**
 * Pivomart teması — PivoXML'den uzaktan yönetim (Site > Tasarım).
 *
 * Pivomart (Woodmart + Elementor yerine geçen hafif WooCommerce teması) ayarlarını `pm_settings` seçeneğinde,
 * ana sayfa/şablon düzenlerini kendi "slot" kayıtlarında tutar ve yalnız WP yönetim ekranından düzenletir.
 * Bu sınıf aynı işlemleri REST ile açar; doğrulama TEMANIN KENDİ şemasıyla yapılır (pm_admin_schema +
 * Pivomart\Schema::sanitize — yönetim ekranındaki kayıtla birebir), yani panelden geçersiz değer yazılamaz.
 *
 *   GET  /pivomart                 → kurulu/aktif/sürüm + ayarlar + ayar şeması (form üretimi için)
 *   PUT  /pivomart/settings        → { values: { "tokens.primary": "#df352e", … } } yalnız şemadaki yollar
 *   POST /pivomart/flush           → tema önbelleği (yönetim ekranındaki "Önbelleği temizle" ile aynı)
 *   GET  /pivomart/layout/<slot>   → düzen JSON'u;  PUT aynı yol → kaydet (tema Layout doğrulaması)
 *
 * Tema yüklü/aktif değilse uçlar 409 döner (kurulum/etkinleştirme /provision ve /self-update ile).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Pivomart
 */
class VST_Pivomart {

	const SLUG = 'pivomart';

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		add_action( 'admin_notices', array( $this, 'pending_notice' ) );
	}

	/** WP yönetimi: Pivomart etkin ama iç sayfalar hâlâ Elementor düzeninde → bozuk görünür; taşıma adımını hatırlat. */
	public function pending_notice() {
		if ( self::SLUG !== get_option( 'template' ) || ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$p = get_transient( 'vst_pm_pages_pending' );
		if ( false === $p ) {
			$p = self::pages_pending();
			set_transient( 'vst_pm_pages_pending', $p ?: array( 'text' => 0, 'layout' => 0 ), 10 * MINUTE_IN_SECONDS );
		}
		if ( ! is_array( $p ) || empty( $p['text'] ) ) {
			return;
		}
		echo '<div class="notice notice-warning"><p><strong>' . esc_html( sprintf( '%d iç sayfa hâlâ Elementor düzeninde', (int) $p['text'] ) ) . '</strong> — '
			. esc_html( 'Pivomart temasında bozuk görünür. PivoXML > Site > Tasarım > Pivomart > "İç sayfaları taşı" ile taşıyın (önce deneme raporu gösterilir).' ) . '</p></div>';
	}

	public function permission() {
		return current_user_can( 'manage_options' );
	}

	/** Durum özeti — /status da kullanır. */
	public static function describe() {
		$theme = wp_get_theme( self::SLUG );
		return array(
			'installed' => $theme->exists(),
			'active'    => self::SLUG === get_option( 'template' ),
			'version'   => $theme->exists() ? (string) $theme->get( 'Version' ) : null,
			'migrate'   => true, // ≥0.68.0: /pivomart/migrate-pages var (panel etkinleştirmeyi buna bağlar)
			'builder'   => function_exists( 'pm_apply_package' ), // tema ≥0.2.24 + eklenti ≥0.69.0: /pivomart/apply, /presets, /preview
			'snapshot'  => self::snapshot_info(), // geçiş öncesi yedek (Geri al) — yoksa null
		);
	}

	/** Tema aktif ve yönetim API'si (şema + ayar sınıfları) yüklenebilir mi. */
	private function ready() {
		if ( self::SLUG !== get_option( 'template' ) || ! class_exists( '\\Pivomart\\Settings' ) ) {
			return new WP_Error( 'vst_pivomart_inactive', 'Pivomart teması bu sitede aktif değil.', array( 'status' => 409 ) );
		}
		if ( ! function_exists( 'pm_admin_schema' ) && defined( 'PM_DIR' ) && is_readable( PM_DIR . '/inc/admin/settings.php' ) ) {
			require_once PM_DIR . '/inc/admin/settings.php'; // şema yalnız yönetim ekranında yükleniyor
		}
		if ( ! function_exists( 'pm_admin_schema' ) || ! class_exists( '\\Pivomart\\Schema' ) ) {
			return new WP_Error( 'vst_pivomart_api', 'Bu Pivomart sürümü uzaktan ayar yönetimini desteklemiyor.', array( 'status' => 409 ) );
		}
		return true;
	}

	public function routes() {
		$p = array( $this, 'permission' );
		register_rest_route( VST_REST_NS, '/pivomart', array( 'methods' => 'GET', 'callback' => array( $this, 'get' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivomart/settings', array( 'methods' => 'PUT', 'callback' => array( $this, 'save' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivomart/flush', array( 'methods' => 'POST', 'callback' => array( $this, 'flush' ), 'permission_callback' => $p ) );
		register_rest_route(
			VST_REST_NS,
			'/pivomart/plugins',
			array(
				array( 'methods' => 'GET', 'callback' => array( $this, 'list_plugins' ), 'permission_callback' => $p ),
				array( 'methods' => 'POST', 'callback' => array( $this, 'manage_plugin' ), 'permission_callback' => $p ),
			)
		);
		register_rest_route(
			VST_REST_NS,
			'/pivomart/pages',
			array(
				array( 'methods' => 'GET', 'callback' => array( $this, 'list_pages' ), 'permission_callback' => $p ),
				array( 'methods' => 'POST', 'callback' => array( $this, 'plan_pages' ), 'permission_callback' => $p ),
			)
		);
		register_rest_route(
			VST_REST_NS,
			'/pivomart/snapshot',
			array(
				array( 'methods' => 'POST', 'callback' => array( $this, 'snapshot' ), 'permission_callback' => $p ),
				array( 'methods' => 'DELETE', 'callback' => array( $this, 'drop_snapshot' ), 'permission_callback' => $p ),
			)
		);
		register_rest_route( VST_REST_NS, '/pivomart/restore', array( 'methods' => 'POST', 'callback' => array( $this, 'restore' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivomart/migrate-pages', array( 'methods' => 'POST', 'callback' => array( $this, 'migrate_pages' ), 'permission_callback' => $p ) );
		// Mağaza Kurucu (eklenti ≥0.69.0, tema ≥0.2.24): şablonlar + bileşen kataloğu, tek seferde paket uygulama, önizleme bağlantısı.
		register_rest_route( VST_REST_NS, '/pivomart/presets', array( 'methods' => 'GET', 'callback' => array( $this, 'presets' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivomart/apply', array( 'methods' => 'POST', 'callback' => array( $this, 'apply' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/pivomart/preview', array( 'methods' => 'POST', 'callback' => array( $this, 'preview' ), 'permission_callback' => $p ) );
		register_rest_route(
			VST_REST_NS,
			'/pivomart/layout/(?P<slot>[a-z0-9_:\-]{1,64})',
			array(
				array( 'methods' => 'GET', 'callback' => array( $this, 'get_layout' ), 'permission_callback' => $p ),
				array( 'methods' => 'PUT', 'callback' => array( $this, 'save_layout' ), 'permission_callback' => $p ),
			)
		);
	}

	/** Şema → istemcinin form üretebileceği düz liste (seçenek listeleri { value, label }). */
	private static function schema_out( array $schema ) {
		$out = array();
		foreach ( $schema as $tab => $def ) {
			$fields = array();
			foreach ( (array) ( $def['fields'] ?? array() ) as $fd ) {
				$row = array( 'path' => (string) $fd['path'], 'type' => (string) $fd['type'], 'label' => (string) ( $fd['label'] ?? $fd['path'] ) );
				foreach ( array( 'min', 'max', 'step', 'help', 'placeholder', 'group' ) as $k ) {
					if ( isset( $fd[ $k ] ) ) {
						$row[ $k ] = $fd[ $k ];
					}
				}
				if ( 'repeater' === $fd['type'] && isset( $fd['fields'] ) ) {
					// Satır alanları (key/type/label/options/default) — panel satır satır düzenler.
					$row['fields'] = array_values( array_map( static function ( $sf ) {
						$o = array( 'key' => (string) $sf['key'], 'type' => (string) ( $sf['type'] ?? 'text' ), 'label' => (string) ( $sf['label'] ?? $sf['key'] ) );
						if ( isset( $sf['options'] ) ) {
							$o['options'] = array_values( array_map( static fn( $x ) => is_array( $x ) ? (string) $x['value'] : (string) $x, (array) $sf['options'] ) );
						}
						if ( isset( $sf['default'] ) ) {
							$o['default'] = $sf['default'];
						}
						return $o;
					}, (array) $fd['fields'] ) );
				}
				if ( isset( $fd['options'] ) ) {
					$row['options'] = array_values( array_map( static fn( $o ) => is_array( $o ) ? array( 'value' => (string) $o['value'], 'label' => (string) ( $o['label'] ?? $o['value'] ) ) : array( 'value' => (string) $o, 'label' => (string) $o ), (array) $fd['options'] ) );
				}
				$fields[] = $row;
			}
			$out[] = array( 'tab' => (string) $tab, 'title' => (string) ( $def['title'] ?? $tab ), 'intro' => (string) ( $def['intro'] ?? '' ), 'fields' => $fields );
		}
		return $out;
	}

	public function get() {
		$base = self::describe();
		$ok   = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return rest_ensure_response( array_merge( $base, array( 'manageable' => false, 'reason' => $ok->get_error_message() ) ) );
		}
		$schema = pm_admin_schema();
		$values = array();
		$images = array();
		foreach ( $schema as $def ) {
			foreach ( (array) ( $def['fields'] ?? array() ) as $fd ) {
				$v                      = \Pivomart\Settings::get( (string) $fd['path'] );
				$values[ $fd['path'] ] = $v;
				if ( 'image' === $fd['type'] && (int) $v > 0 ) {
					$images[ $fd['path'] ] = (string) wp_get_attachment_image_url( (int) $v, 'medium' );
				}
			}
		}
		$slots = array();
		if ( class_exists( '\\Pivomart\\Slots' ) ) {
			foreach ( get_posts( array( 'post_type' => \Pivomart\Slots::TYPE, 'post_status' => 'publish', 'posts_per_page' => 50 ) ) as $p ) {
				$slots[] = (string) get_post_meta( $p->ID, '_pm_slot', true );
			}
		}
		$res = rest_ensure_response( array_merge( $base, array( 'manageable' => true, 'schema' => self::schema_out( $schema ), 'values' => $values, 'images' => $images, 'slots' => array_values( array_filter( $slots ) ), 'pages' => self::pages_pending() ) ) );
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}

	/**
	 * Tema aktifken HÂLÂ Elementor düzeninde duran yayındaki sayfalar (Pivomart onları düzgün çizmez → bozuk görünür).
	 * Sayfa çizdirmeden, temanın taşıma aracının atlama kurallarıyla sayar: text = taşınabilir metin sayfası,
	 * layout = ürün/vitrin parçacıklı sayfa (tema "Sayfa düzenleri" ile kurulmalı). Araç yoksa null.
	 */
	private static function pages_pending() {
		if ( ! function_exists( 'pm_migrate_layout_widget' ) || ! function_exists( 'pm_migrate_pivoxml_owned' ) ) {
			return null;
		}
		// "Dokunma" seçilen sayfalar da sayılmaz (kullanıcı kararı; Elementor kapanınca bozuk görünecekleri eklenti listesinde yazar).
		$skip   = array_merge( array_keys( self::store_pages() ), array_map( 'intval', (array) get_option( self::KEEP_OPTION, array() ) ) );
		$text   = 0;
		$layout = 0;
		$ids    = get_posts( array( 'post_type' => 'page', 'post_status' => 'publish', 'posts_per_page' => 500, 'fields' => 'ids', 'meta_key' => '_elementor_edit_mode', 'meta_value' => 'builder' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		foreach ( $ids as $id ) {
			$id = (int) $id;
			if ( in_array( $id, $skip, true ) || ( class_exists( '\\Pivomart\\Slots' ) && \Pivomart\Slots::get( 'page:' . $id ) ) || pm_migrate_pivoxml_owned( $id ) ) {
				continue;
			}
			$data = json_decode( (string) get_post_meta( $id, '_elementor_data', true ), true );
			if ( ! is_array( $data ) ) {
				continue;
			}
			if ( '' !== pm_migrate_layout_widget( $data ) ) {
				++$layout;
			} elseif ( ! function_exists( 'pm_migrate_from_data' ) || ! class_exists( '\\Pivomart\\ContentClean' )
				|| mb_strlen( wp_strip_all_tags( \Pivomart\ContentClean::clean( pm_migrate_from_data( $data ) ) ) ) >= 80 ) {
				++$text; // araçla aynı eşik: metni olmayan sayfa taşınmaz, sayılmaz
			}
		}
		return array( 'text' => $text, 'layout' => $layout );
	}

	/**
	 * Görsel alanı: ek dosya id'si ya da { url } → medyaya içe alınıp id yazılır (tema görselleri ek dosya ister).
	 *
	 * @return int|WP_Error
	 */
	private static function image_value( $v ) {
		if ( is_array( $v ) && ! empty( $v['url'] ) ) {
			$url = esc_url_raw( (string) $v['url'] );
			if ( ! preg_match( '#^https://#i', $url ) ) {
				return new WP_Error( 'vst_pivomart_img', 'Görsel adresi https olmalı.', array( 'status' => 400 ) );
			}
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
			$id = media_sideload_image( $url, 0, null, 'id' );
			return is_wp_error( $id ) ? $id : (int) $id;
		}
		return absint( $v );
	}

	public function save( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$raw = $r->get_param( 'values' );
		if ( ! is_array( $raw ) || ! $raw ) {
			return new WP_Error( 'vst_pivomart_empty', 'Kaydedilecek değer yok.', array( 'status' => 400 ) );
		}
		$saved = get_option( \Pivomart\Settings::OPTION, array() );
		$saved = is_array( $saved ) ? $saved : array();
		$done    = array();
		$invalid = array();
		foreach ( pm_admin_schema() as $def ) {
			foreach ( (array) ( $def['fields'] ?? array() ) as $fd ) {
				if ( ! array_key_exists( $fd['path'], $raw ) ) {
					continue;
				}
				$v = $raw[ $fd['path'] ];
				if ( 'image' === $fd['type'] ) {
					$v = self::image_value( $v );
					if ( is_wp_error( $v ) ) {
						return $v;
					}
				}
				if ( 'repeater' === $fd['type'] && is_string( $v ) ) {
					$v = json_decode( $v, true );
				}
				if ( 'repeater' === $fd['type'] && ! is_array( $v ) ) {
					$v = array();
				}
				if ( 'select' === $fd['type'] ) {
					$fd['options'] = array_map( static fn( $o ) => is_array( $o ) ? $o['value'] : $o, (array) $fd['options'] );
				}
				// Yönetim ekranının kaydıyla AYNI temizleme (tema şeması + WP bağlamı).
				$clean = \Pivomart\Schema::sanitize( array( $fd ), array( 'v' => $v ), \Pivomart\Schema::wp_ctx() );
				$val   = $clean['v'] ?? null;
				if ( 'facts.kesim_saati' === $fd['path'] && '' !== $val && ! preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', (string) $val ) ) {
					$val = '';
				}
				// Temizleyici geçersiz değeri BOŞA çevirir (ör. bozuk renk → ''): dolu girdi boşa düştüyse yazma,
				// isteği reddet — yoksa panelden yanlış bir değer sitedeki ayarı sessizce silerdi.
				$given = is_scalar( $v ) ? trim( (string) $v ) : ( is_array( $v ) ? count( $v ) : 0 );
				if ( in_array( $fd['type'], array( 'color', 'number', 'select', 'url' ), true ) && '' !== $given && 0 !== $given && ( null === $val || '' === $val ) ) {
					$invalid[] = $fd['label'] ?? $fd['path'];
					continue;
				}
				pm_set_path( $saved, $fd['path'], $val );
				$done[] = $fd['path'];
			}
		}
		if ( $invalid ) {
			return new WP_Error( 'vst_pivomart_invalid', 'Geçersiz değer: ' . implode( ', ', $invalid ) . ' — hiçbir ayar kaydedilmedi.', array( 'status' => 400 ) );
		}
		$unknown = array_values( array_diff( array_keys( $raw ), $done, $invalid ) );
		if ( ! $done ) {
			return new WP_Error( 'vst_pivomart_paths', 'Tanınan ayar yok: ' . implode( ', ', $unknown ), array( 'status' => 400 ) );
		}
		\Pivomart\Settings::save( $saved );
		if ( class_exists( '\\Pivomart\\Cache' ) ) {
			\Pivomart\Cache::bump( 'settings' );
		}
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true, 'saved' => $done, 'ignored' => $unknown ) );
	}

	public function flush() {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		if ( class_exists( '\\Pivomart\\Cache' ) ) {
			foreach ( \Pivomart\Cache::GROUPS as $g ) {
				\Pivomart\Cache::bump( $g );
			}
		}
		$up = wp_upload_dir( null, false );
		foreach ( glob( $up['basedir'] . '/pivomart/cache/*' ) ?: array() as $f ) {
			@unlink( $f ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		wp_cache_flush();
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true ) );
	}

	/** Tema kurucu API'si (pm_apply_package) var mı — tema ≥0.2.24. */
	private function builder_ready() {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		if ( ! function_exists( 'pm_apply_package' ) || ! function_exists( 'pm_package_presets' ) ) {
			return new WP_Error( 'vst_pivomart_builder', 'Bu Pivomart sürümü Mağaza Kurucu paketini desteklemiyor (tema ≥0.2.24 gerekir).', array( 'status' => 409 ) );
		}
		return true;
	}

	/** GET /pivomart/presets → { presets: [ {id,title,text,settings,layouts} ], components: [ {id,title,category,variants,fields} ], menus: {konum: ad}, icons: [ad], version }. */
	public function presets() {
		$ok = $this->builder_ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		return rest_ensure_response(
			array(
				'presets'    => pm_package_presets(),
				'components' => pm_package_components(),
				'menus'      => get_registered_nav_menus(),
				'icons'      => class_exists( '\\Pivomart\\Icons' ) ? \Pivomart\Icons::names() : array(),
				'version'    => defined( 'PM_VERSION' ) ? PM_VERSION : '',
			)
		);
	}

	/**
	 * POST /pivomart/apply { package, dry? } → temanın pm_apply_package'i. Önce tamamı doğrulanır; hata varsa (422) hiçbir
	 * şey yazılmaz. Yanıt: { ok, dry, errors[], warnings[], missing[], written{settings,texts,layouts[],menus[],images,site[]} }.
	 */
	public function apply( WP_REST_Request $r ) {
		$ok = $this->builder_ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$pkg = $r->get_param( 'package' );
		if ( ! is_array( $pkg ) ) {
			return new WP_Error( 'vst_pivomart_pkg', 'Paket (package) gerekli.', array( 'status' => 400 ) );
		}
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 280 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors -- görsel indirme sürebilir.
		}
		$res = pm_apply_package( $pkg, (bool) $r->get_param( 'dry' ) );
		if ( ! $res['ok'] ) {
			return new WP_REST_Response( $res, 422 );
		}
		if ( ! $res['dry'] && class_exists( 'VST_Cache' ) ) {
			VST_Cache::purge_all();
		}
		return rest_ensure_response( $res );
	}

	/** POST /pivomart/preview { ttl? (sn, 300–86400) } → { url, expires } — bakım modundaki siteyi gösteren süreli bağlantı. */
	public function preview( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		if ( ! function_exists( 'pm_preview_token_new' ) ) {
			return new WP_Error( 'vst_pivomart_preview', 'Bu Pivomart sürümü önizleme bağlantısını desteklemiyor (tema ≥0.2.24).', array( 'status' => 409 ) );
		}
		$ttl = (int) $r->get_param( 'ttl' );
		$ttl = $ttl > 0 ? $ttl : HOUR_IN_SECONDS;
		$tok = pm_preview_token_new( $ttl );
		return rest_ensure_response( array( 'url' => add_query_arg( 'pm_preview', $tok, home_url( '/' ) ), 'expires' => time() + max( 300, min( $ttl, DAY_IN_SECONDS ) ) ) );
	}

	public function get_layout( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$slot = (string) $r['slot'];
		if ( ! class_exists( '\\Pivomart\\Slots' ) || ! \Pivomart\Slots::valid_slot( $slot ) ) {
			return new WP_Error( 'vst_pivomart_slot', 'Geçersiz düzen yuvası.', array( 'status' => 400 ) );
		}
		return rest_ensure_response( array( 'slot' => $slot, 'layout' => \Pivomart\Slots::get( $slot ) ) );
	}

	public function save_layout( WP_REST_Request $r ) {
		$ok = $this->ready();
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		$slot = (string) $r['slot'];
		$data = $r->get_param( 'layout' );
		if ( ! class_exists( '\\Pivomart\\Slots' ) || ! \Pivomart\Slots::valid_slot( $slot ) || ! is_array( $data ) ) {
			return new WP_Error( 'vst_pivomart_slot', 'Geçersiz düzen yuvası ya da gövde.', array( 'status' => 400 ) );
		}
		// Tema Layout doğrulaması + bileşen şemalarıyla temizler; geçersiz düzen reddedilir.
		if ( ! \Pivomart\Slots::save( $slot, $data ) ) {
			return new WP_Error( 'vst_pivomart_layout', 'Düzen tema doğrulamasından geçmedi.', array( 'status' => 422 ) );
		}
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true, 'slot' => $slot ) );
	}

	/**
	 * Woodmart/Elementor iç sayfalarını (Hakkımızda, Teslimat, KVKK…) Pivomart içeriğine taşı — temanın kendi aracı
	 * `pm_migrate_pages` (inc/migrate.php). Sözleşmeleri ({{değişkenli}} / VST_Contracts::docs() slug'ları) tema atlar.
	 * Gövde: { dry: bool (varsayılan true), ids?: int[], force?: bool, show?: int (tek sayfanın dönüşmüş HTML'i) }.
	 * Yanıt: ön koşullar (satıcı bilgisi, Elementor/WoodMart Core) + satırlar (html yalnız show ile).
	 */
	public function migrate_pages( WP_REST_Request $r ) {
		if ( self::SLUG !== get_option( 'template' ) || ! function_exists( 'pm_migrate_pages' ) ) {
			return new WP_Error( 'vst_pivomart_migrate', 'Sayfa taşıma için Pivomart (sayfa taşıma aracını içeren sürüm) bu sitede aktif olmalı.', array( 'status' => 409 ) );
		}
		$dry  = false !== $r->get_param( 'dry' ); // açıkça false değilse DENEME — yanlışlıkla taşıma olmasın
		$ids  = array_values( array_filter( array_map( 'intval', (array) ( $r->get_param( 'ids' ) ?: array() ) ) ) );
		$show = (int) $r->get_param( 'show' );
		if ( $show ) {
			$ids = array( $show );
			$dry = true;
		}
		if ( ! $dry && ! $ids ) {
			return new WP_Error( 'vst_pivomart_migrate', 'Taşınacak sayfaları seçin (önce deneme raporu).', array( 'status' => 400 ) );
		}
		$rows = pm_migrate_pages( array( 'dry' => $dry, 'ids' => $ids, 'force' => (bool) $r->get_param( 'force' ) ) );
		$out  = array();
		foreach ( $rows as $row ) {
			$row['link']  = get_permalink( (int) $row['id'] ) ?: '';
			$row['title'] = html_entity_decode( (string) $row['title'], ENT_QUOTES, 'UTF-8' );
			if ( ! $show ) {
				unset( $row['html'] );
			}
			$out[] = $row;
		}
		if ( ! $dry ) {
			delete_transient( 'vst_pm_pages_pending' );
			do_action( 'litespeed_purge_all' );
		}
		$facts   = array( 'unvan' => 'Ticari ünvan', 'adres' => 'Adres', 'telefon' => 'Telefon', 'eposta' => 'E-posta', 'mersis' => 'MERSİS no', 'vergi' => 'Vergi dairesi / no' );
		$missing = array();
		foreach ( $facts as $k => $label ) {
			$v = class_exists( '\\Pivomart\\Facts' ) ? \Pivomart\Facts::get( $k ) : null;
			if ( null === $v || '' === trim( (string) $v ) ) {
				$missing[] = $label;
			}
		}
		return rest_ensure_response(
			array(
				'dry'            => $dry,
				'rows'           => $out,
				'missing_facts'  => $missing,
				'elementor'      => did_action( 'elementor/loaded' ) > 0,
				'woodmart_core'  => (bool) preg_grep( '#^woodmart-core/#', (array) get_option( 'active_plugins', array() ) ),
			)
		);
	}

	/* ------------------------------------------------------------- sayfa planı (Pivomart'a geçiş, etkinleştirmeden ÖNCE) */

	/** Kullanıcının "dokunma" dediği Elementor sayfaları: bekleyen sayısına girmez, uyarı/kilit üretmez. */
	const KEEP_OPTION = 'vst_pm_keep_pages';

	/** Temanın taşıma aracıyla aynı vitrin parçacığı kuralı (tema aktif değilken de sınıflandırabilmek için kopya). */
	const LAYOUT_WIDGETS = '/product|slider|carousel|posts|portfolio|banner|brands|categor|instagram|google_maps|map|countdown|menu|search|wd_images|gallery|video/i';

	/** Tema listeleriyle (/cok-satanlar/ …) ya da Pivomart'ta olmayan özellikle aynı adresli eski sayfalar → taslağa alma önerisi. */
	const ROUTE_PAGES = array(
		'cok-satanlar'    => 'Pivomart\'ın kendi "Çok satanlar" listesi bu adreste çalışır; eski sayfa taslağa alınabilir.',
		'yeni-urunler'    => 'Pivomart\'ın kendi "Yeni ürünler" listesi bu adreste çalışır; eski sayfa taslağa alınabilir.',
		'firsat-urunleri' => 'Pivomart\'ın kendi "Fırsat ürünleri" listesi bu adreste çalışır; eski sayfa taslağa alınabilir.',
		'karsilastir'     => 'Pivomart\'ta karşılaştırma yok; taslağa alıp adresi ana sayfaya/mağazaya yönlendirin (301).',
		'compare'         => 'Pivomart\'ta karşılaştırma yok; taslağa alıp adresi ana sayfaya/mağazaya yönlendirin (301).',
	);

	/** Ana sayfa + WooCommerce sayfaları: tema/WooCommerce çizer, plana girmez. */
	private static function store_pages() {
		$out = array();
		foreach ( array( 'page_on_front' => 'Ana sayfa', 'woocommerce_shop_page_id' => 'Mağaza', 'woocommerce_cart_page_id' => 'Sepet', 'woocommerce_checkout_page_id' => 'Ödeme', 'woocommerce_myaccount_page_id' => 'Hesabım' ) as $opt => $label ) {
			$id = (int) get_option( $opt );
			if ( $id ) {
				$out[ $id ] = $label;
			}
		}
		return $out;
	}

	/** Pivomart sayfa düzeni (pm_layout yazısı, _pm_slot = page:<id>) olan sayfalar — tema aktif olmasa da DB'den okunur. */
	private static function slot_pages() {
		$out = array();
		foreach ( get_posts( array( 'post_type' => 'pm_layout', 'post_status' => 'publish', 'posts_per_page' => 300, 'fields' => 'ids', 'no_found_rows' => true ) ) as $lid ) {
			if ( preg_match( '/^page:(\d+)$/', (string) get_post_meta( $lid, '_pm_slot', true ), $m ) ) {
				$out[ (int) $m[1] ] = true;
			}
		}
		return $out;
	}

	/** PivoXML sözleşme sayfası mı (temanın pm_migrate_pivoxml_owned kuralının eşi: {{değişken}} ya da sözleşme slug'ı). */
	private static function contract_page( $id ) {
		if ( preg_match( '/{{\s*[a-z][a-z0-9_]*\s*}}/', (string) get_post_field( 'post_content', $id ) ) ) {
			return true;
		}
		if ( class_exists( 'VST_Contracts' ) && method_exists( 'VST_Contracts', 'docs' ) ) {
			return in_array( (string) get_post_field( 'post_name', $id ), array_column( ( new VST_Contracts() )->docs(), 'slug' ), true );
		}
		return false;
	}

	private static function layout_widget( array $els ) {
		foreach ( $els as $el ) {
			$w = (string) ( $el['widgetType'] ?? '' );
			if ( '' !== $w && preg_match( self::LAYOUT_WIDGETS, $w ) ) {
				return $w;
			}
			$in = self::layout_widget( (array) ( $el['elements'] ?? array() ) );
			if ( '' !== $in ) {
				return $in;
			}
		}
		return '';
	}

	/** Elementor verisindeki metin uzunluğu (kabaca; tema 80 karakter altını "metin yok" sayıp atlar). */
	private static function text_len( $v ) {
		if ( is_string( $v ) ) {
			return preg_match( '/\s/u', $v ) ? mb_strlen( trim( wp_strip_all_tags( $v ) ) ) : 0; // tek kelimelik ayar değerleri (renk, id…) sayılmaz
		}
		if ( ! is_array( $v ) ) {
			return 0; // sayı/bool/null
		}
		$n = 0;
		foreach ( $v as $k => $x ) {
			if ( ! in_array( $k, array( 'id', 'elType', 'widgetType', '_css_classes', 'html_tag' ), true ) ) {
				$n += self::text_len( $x );
			}
		}
		return $n;
	}

	/** Satıcı bilgilerinde (vst_settings['seller']) eksik olanlar — taşımada bu bilgiler [pm_bilgi] kısa koduna çevrilir. */
	private static function missing_seller() {
		$s       = get_option( 'vst_settings', array() );
		$s       = ( is_array( $s ) && isset( $s['seller'] ) && is_array( $s['seller'] ) ) ? $s['seller'] : array();
		$missing = array();
		foreach ( array( 'unvan' => 'Ticari ünvan', 'adres' => 'Adres', 'telefon' => 'Telefon', 'eposta' => 'E-posta', 'mersis' => 'MERSİS no', 'vergi_no' => 'Vergi no', 'vergi_dairesi' => 'Vergi dairesi' ) as $k => $label ) {
			if ( '' === trim( (string) ( $s[ $k ] ?? '' ) ) ) {
				$missing[] = $label;
			}
		}
		return $missing;
	}

	/**
	 * GET /pivomart/pages — yayındaki sayfalar + geçişte ne olacağı (tema aktif olmasa da çalışır).
	 * kind: store | contract | migrated | layout | text | empty | plain; choices: seçilebilir işlemler (migrate | keep | draft);
	 * suggest: önerilen işlem. Taşıma tema etkinleşince temanın aracıyla (migrate-pages) seçili sayfalara yapılır.
	 */
	public function list_pages() {
		$store = self::store_pages();
		$slots = self::slot_pages();
		$keep  = array_map( 'intval', (array) get_option( self::KEEP_OPTION, array() ) );
		$ids   = get_posts( array( 'post_type' => 'page', 'post_status' => 'publish', 'posts_per_page' => 500, 'fields' => 'ids', 'orderby' => 'title', 'order' => 'ASC' ) );
		$out   = array();
		foreach ( $ids as $id ) {
			$id        = (int) $id;
			$slug      = (string) get_post_field( 'post_name', $id );
			$elementor = 'builder' === get_post_meta( $id, '_elementor_edit_mode', true );
			$data      = $elementor ? json_decode( (string) get_post_meta( $id, '_elementor_data', true ), true ) : null;
			$row       = array( 'id' => $id, 'title' => html_entity_decode( get_the_title( $id ), ENT_QUOTES, 'UTF-8' ), 'slug' => $slug, 'link' => (string) get_permalink( $id ), 'elementor' => $elementor, 'chars' => 0, 'kind' => 'plain', 'note' => '', 'choices' => array( 'keep', 'draft' ), 'suggest' => 'keep' );
			if ( isset( $store[ $id ] ) ) {
				$row['kind']    = 'store';
				$row['note']    = $store[ $id ] . ' — WooCommerce / tema çizer' . ( 'Ana sayfa' === $store[ $id ] ? ' (Pivomart > Anasayfa düzeni)' : '' ) . '; dokunulmaz.';
				$row['choices'] = array();
			} elseif ( self::contract_page( $id ) ) {
				$row['kind']    = 'contract';
				$row['note']    = 'PivoXML sözleşmesi — metni Velocity > Sözleşmeler\'den gelir; tema dokunmaz.';
				$row['choices'] = array();
			} elseif ( isset( $slots[ $id ] ) ) {
				$row['kind'] = 'slot';
				$row['note'] = 'Pivomart sayfa düzeni kurulu — tema bu düzeni çizer; içeriğe dokunulmaz.';
			} elseif ( ! $elementor && '' !== (string) get_post_meta( $id, '_pm_from_elementor', true ) ) {
				$row['kind'] = 'migrated';
				$row['note'] = 'Pivomart içeriğine taşınmış.';
			} elseif ( $elementor && is_array( $data ) && '' !== ( $w = self::layout_widget( $data ) ) ) {
				$row['kind'] = 'layout';
				$row['note'] = sprintf( 'Ürün/vitrin parçacığı var (%s) — metin olarak taşınamaz; Pivomart\'ta Sayfa düzenleriyle kurulur. Elementor kapanınca bozuk görünür.', $w );
			} elseif ( $elementor ) {
				$row['chars']   = is_array( $data ) ? self::text_len( $data ) : 0;
				$row['kind']    = $row['chars'] >= 80 ? 'text' : 'empty';
				$row['note']    = 'text' === $row['kind'] ? 'Elementor bilgi sayfası — sade içeriğe taşınabilir (eski içerik saklanır).' : 'Elementor sayfası ama metni yok denecek kadar az — taşınacak bir şey yok.';
				$row['choices'] = 'text' === $row['kind'] ? array( 'migrate', 'keep', 'draft' ) : array( 'keep', 'draft' );
				$row['suggest'] = 'text' === $row['kind'] && ! in_array( $id, $keep, true ) ? 'migrate' : 'keep';
			} else {
				$row['note'] = 'Elementor\'suz — Pivomart\'ta olduğu gibi görünür.';
			}
			if ( isset( self::ROUTE_PAGES[ $slug ] ) && $row['choices'] && 'slot' !== $row['kind'] ) {
				$row['note']    = self::ROUTE_PAGES[ $slug ];
				$row['suggest'] = 'draft';
			}
			$out[] = $row;
		}
		$res = rest_ensure_response(
			array(
				'pages'           => $out,
				'missing_seller'  => self::missing_seller(),
				'pivomart_active' => self::SLUG === get_option( 'template' ),
			)
		);
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}

	/**
	 * POST /pivomart/pages { keep: int[], draft: int[] } — etkinleştirmeden önce planı uygular: "dokunma" listesi kaydedilir,
	 * seçilenler taslağa alınır (silinmez; WordPress > Sayfalar'dan geri yayınlanır). Ana sayfa / Woo / sözleşme taslağa alınamaz.
	 */
	public function plan_pages( WP_REST_Request $r ) {
		$keep  = array_values( array_unique( array_filter( array_map( 'intval', (array) ( $r->get_param( 'keep' ) ?: array() ) ) ) ) );
		$draft = array_values( array_unique( array_filter( array_map( 'intval', (array) ( $r->get_param( 'draft' ) ?: array() ) ) ) ) );
		$store = self::store_pages();
		foreach ( array_merge( $keep, $draft ) as $id ) {
			if ( 'page' !== get_post_type( $id ) ) {
				return new WP_Error( 'vst_pm_pages', sprintf( 'Sayfa bulunamadı (#%d).', $id ), array( 'status' => 400 ) );
			}
		}
		foreach ( $draft as $id ) {
			if ( isset( $store[ $id ] ) || self::contract_page( $id ) ) {
				return new WP_Error( 'vst_pm_pages', sprintf( '"%s" taslağa alınamaz (mağaza / sözleşme sayfası).', get_the_title( $id ) ), array( 'status' => 400 ) );
			}
		}
		update_option( self::KEEP_OPTION, $keep, false );
		$done = 0;
		foreach ( $draft as $id ) {
			if ( 'publish' !== get_post_status( $id ) ) {
				continue;
			}
			$res = wp_update_post( array( 'ID' => $id, 'post_status' => 'draft' ), true );
			if ( is_wp_error( $res ) ) {
				return new WP_Error( 'vst_pm_pages', sprintf( '"%s" taslağa alınamadı: %s', get_the_title( $id ), $res->get_error_message() ), array( 'status' => 500 ) );
			}
			update_post_meta( $id, '_vst_pm_drafted', gmdate( 'c' ) );
			++$done;
		}
		delete_transient( 'vst_pm_pages_pending' );
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true, 'kept' => count( $keep ), 'drafted' => $done ) );
	}

	/* ------------------------------------------------------------- geçiş yedeği (etkinleştirmeden ÖNCE) + geri al */

	const SNAPSHOT_OPTION = 'vst_pm_snapshot';
	const SNAPSHOT_META   = '_vst_pm_snapshot';
	/** Geçişin sayfada değiştirdiği meta'lar (taşıma: edit_mode silinir, from_elementor/pre_migration yazılır; plan: drafted). */
	const SNAPSHOT_PAGE_META = array( '_elementor_edit_mode', '_pm_from_elementor', '_pm_pre_migration_content', '_vst_pm_drafted' );

	/** Durum özeti (describe/GET): yedek yoksa null. */
	public static function snapshot_info() {
		$s = get_option( self::SNAPSHOT_OPTION );
		if ( ! is_array( $s ) || empty( $s['at'] ) ) {
			return null;
		}
		$theme = wp_get_theme( (string) $s['stylesheet'] );
		return array(
			'at'      => (string) $s['at'],
			'theme'   => $theme->exists() ? (string) $theme->get( 'Name' ) : (string) $s['stylesheet'],
			'plugins' => count( (array) $s['active_plugins'] ),
			'pages'   => count( (array) $s['pages'] ),
		);
	}

	/**
	 * POST /pivomart/snapshot { pages: int[] } — o anki durumu kaydeder: aktif tema, etkin eklentiler, widget yerleşimi,
	 * "dokunma" listesi ve geçişte değişecek sayfaların durumu/içeriği/meta'ları (sayfa başına post meta). Veritabanının tam
	 * yedeği DEĞİLDİR; geçişin dokunduğu her şeyi kapsar. Pivomart'a geçilmiş ve yedek varsa üzerine yazılmaz (asıl durum kaybolur).
	 */
	public function snapshot( WP_REST_Request $r ) {
		$ids = array_values( array_unique( array_filter( array_map( 'intval', (array) ( $r->get_param( 'pages' ) ?: array() ) ) ) ) );
		foreach ( $ids as $id ) {
			if ( 'page' !== get_post_type( $id ) ) {
				return new WP_Error( 'vst_pm_snapshot', sprintf( 'Sayfa bulunamadı (#%d).', $id ), array( 'status' => 400 ) );
			}
		}
		// Yedek zaten varsa (ör. ilk deneme yarıda kaldı) ÜZERİNE YAZILMAZ: asıl geçiş öncesi hâl odur. Yalnız yeni sayfalar eklenir.
		$old = get_option( self::SNAPSHOT_OPTION );
		if ( is_array( $old ) && ! empty( $old['at'] ) ) {
			$known = array_map( 'intval', (array) ( $old['pages'] ?? array() ) );
			foreach ( array_diff( $ids, $known ) as $id ) {
				self::snapshot_page( $id );
				$known[] = $id;
			}
			$old['pages'] = array_values( $known );
			update_option( self::SNAPSHOT_OPTION, $old, false );
			return rest_ensure_response( array( 'ok' => true, 'reused' => true, 'snapshot' => self::snapshot_info() ) );
		}
		foreach ( $ids as $id ) {
			self::snapshot_page( $id );
		}
		update_option(
			self::SNAPSHOT_OPTION,
			array(
				'at'               => current_time( 'mysql' ),
				'template'         => (string) get_option( 'template' ),
				'stylesheet'       => (string) get_option( 'stylesheet' ),
				'active_plugins'   => array_values( (array) get_option( 'active_plugins', array() ) ),
				'sidebars_widgets' => get_option( 'sidebars_widgets' ),
				'keep'             => get_option( self::KEEP_OPTION, null ),
				'pages'            => $ids,
			),
			false
		);
		return rest_ensure_response( array( 'ok' => true, 'reused' => false, 'snapshot' => self::snapshot_info() ) );
	}

	/** Sayfanın geçişte değişecek her şeyi (durum, içerik, ilgili meta'lar) sayfanın kendi meta'sına. */
	private static function snapshot_page( $id ) {
		$meta = array();
		foreach ( self::SNAPSHOT_PAGE_META as $k ) {
			$meta[ $k ] = metadata_exists( 'post', $id, $k ) ? get_post_meta( $id, $k, true ) : null;
		}
		$post = get_post( $id );
		update_post_meta( $id, self::SNAPSHOT_META, wp_slash( array( 'status' => $post->post_status, 'content' => $post->post_content, 'meta' => $meta ) ) );
	}

	/**
	 * POST /pivomart/restore — yedekteki duruma döner: eski tema etkinleşir, eklentiler yedekteki gibi açılır/kapanır
	 * (Velocity + WooCommerce hep açık kalır), widget yerleşimi ve sayfalar (durum, içerik, Elementor kaydı) geri yazılır.
	 * Silinmiş eklenti geri getirilemez → `missing` listesinde döner. Başarılıysa yedek kaldırılır.
	 */
	public function restore() {
		$s = get_option( self::SNAPSHOT_OPTION );
		if ( ! is_array( $s ) || empty( $s['at'] ) ) {
			return new WP_Error( 'vst_pm_restore', 'Geçiş yedeği bulunamadı.', array( 'status' => 404 ) );
		}
		if ( ! wp_get_theme( (string) $s['stylesheet'] )->exists() ) {
			return new WP_Error( 'vst_pm_restore', 'Yedekteki tema (' . $s['stylesheet'] . ') sitede yok — WordPress > Görünüm > Temalar\'dan kurun.', array( 'status' => 409 ) );
		}
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		// 1) Sayfalar
		$pages = 0;
		foreach ( (array) $s['pages'] as $pid ) {
			$pid  = (int) $pid;
			$snap = get_post_meta( $pid, self::SNAPSHOT_META, true );
			if ( ! is_array( $snap ) || ! get_post( $pid ) ) {
				continue;
			}
			wp_update_post( wp_slash( array( 'ID' => $pid, 'post_status' => (string) $snap['status'], 'post_content' => (string) $snap['content'] ) ) );
			foreach ( (array) $snap['meta'] as $k => $v ) {
				if ( null === $v ) {
					delete_post_meta( $pid, $k );
				} else {
					update_post_meta( $pid, $k, wp_slash( $v ) );
				}
			}
			delete_post_meta( $pid, self::SNAPSHOT_META );
			++$pages;
		}
		// 2) Eklentiler: yedekte açık olanlar açılır, sonradan açılanlar kapanır (korumalılar hariç)
		$all     = get_plugins();
		$want    = (array) $s['active_plugins'];
		$missing = array();
		foreach ( $want as $file ) {
			if ( ! isset( $all[ $file ] ) ) {
				$missing[] = $file;
			} elseif ( ! is_plugin_active( $file ) ) {
				$res = activate_plugin( $file, '', false, true );
				if ( is_wp_error( $res ) ) {
					$missing[] = $file . ' (' . $res->get_error_message() . ')';
				}
			}
		}
		foreach ( (array) get_option( 'active_plugins', array() ) as $file ) {
			$dir = strtolower( dirname( $file ) === '.' ? basename( $file, '.php' ) : dirname( $file ) );
			if ( ! in_array( $file, $want, true ) && ! in_array( $dir, self::PROTECTED_PLUGINS, true ) ) {
				deactivate_plugins( $file, true );
			}
		}
		// 3) Tema + widget yerleşimi (WP tema değişiminde widget'ları yeniden eşler; yedektekini geri yaz)
		if ( (string) get_option( 'stylesheet' ) !== (string) $s['stylesheet'] ) {
			switch_theme( (string) $s['stylesheet'] );
		}
		if ( false !== $s['sidebars_widgets'] && null !== $s['sidebars_widgets'] ) {
			update_option( 'sidebars_widgets', $s['sidebars_widgets'] );
		}
		if ( null === $s['keep'] ) {
			delete_option( self::KEEP_OPTION );
		} else {
			update_option( self::KEEP_OPTION, $s['keep'], false );
		}
		delete_option( self::SNAPSHOT_OPTION );
		delete_transient( 'vst_pm_pages_pending' );
		flush_rewrite_rules();
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true, 'theme' => (string) $s['stylesheet'], 'pages' => $pages, 'missing' => $missing ) );
	}

	/** DELETE /pivomart/snapshot — geçiş başarılı, yedeğe gerek yok (sayfa başına yedek meta'ları da silinir). */
	public function drop_snapshot() {
		$s = get_option( self::SNAPSHOT_OPTION );
		foreach ( (array) ( is_array( $s ) ? ( $s['pages'] ?? array() ) : array() ) as $pid ) {
			delete_post_meta( (int) $pid, self::SNAPSHOT_META );
		}
		delete_option( self::SNAPSHOT_OPTION );
		return rest_ensure_response( array( 'ok' => true ) );
	}

	/* ------------------------------------------------------------- eklentiler (Pivomart'a geçiş) */

	/** Asla kapatılamaz/silinemez: mağazanın kendisi. */
	const PROTECTED_PLUGINS = array( 'velocity-storefront', 'woocommerce' );

	/**
	 * Eklentinin Pivomart'a geçişteki rolü (öneri; karar kullanıcının):
	 *  builder   = sayfa kurucu / eski tema eklentisi — Pivomart etkin ve iç sayfalar taşınmadan KİLİTLİ (yoksa site bozulur)
	 *  duplicate = Pivomart aynı özelliği kendisi sunuyor (kontrol edip kapatılabilir)
	 *  measure   = ölçüm: Pivomart GA4/Ads'i kendisi kurar, ikisi birlikte açıkken çift sayım olur
	 */
	private static function plugin_role( $dir ) {
		if ( preg_match( '/elementor|^pro-elements$|^woodmart|^js_composer$|^revslider$|^kirki$/', $dir ) ) {
			$keep = count( (array) get_option( self::KEEP_OPTION, array() ) );
			return array( 'builder', 'Sayfa kurucu / eski tema eklentisi. Pivomart etkinleşip iç sayfalar taşındıktan (ve vitrin sayfaları Pivomart düzenleriyle kurulduktan) sonra kapatılabilir.'
				. ( $keep ? sprintf( ' "Dokunma" seçilen %d sayfa Elementor kapanınca düzensiz görünür.', $keep ) : '' ) );
		}
		if ( preg_match( '/^yith-woocommerce-(wishlist|compare)|^ti-woocommerce-wishlist|^woo-smart-(wishlist|compare)/', $dir ) ) {
			return array( 'duplicate', 'Pivomart\'ın kendi favori / karşılaştırma listesi var; sitede kontrol edip kapatabilirsiniz.' );
		}
		if ( preg_match( '/^duracelltomi-google-tag-manager|^google-site-kit$|^woocommerce-google-analytics|^pixelyoursite/', $dir ) ) {
			return array( 'measure', 'Pivomart GA4 + Google Ads ölçümünü kendisi kurar; ikisi birlikte açıkken satışlar iki kez sayılır. Tema ölçümü doğrulanınca birini kapatın.' );
		}
		return array( '', '' );
	}

	/** builder eklentileri ne zaman kapatılabilir: Pivomart aktif + taşınmamış metin/vitrin sayfası yok. '' = serbest. */
	private static function builder_lock() {
		if ( self::SLUG !== get_option( 'template' ) ) {
			return 'Mevcut tema bu eklentiyle çalışıyor — önce Pivomart\'ı etkinleştirip iç sayfaları taşıyın.';
		}
		$p = self::pages_pending();
		if ( is_array( $p ) && ( $p['text'] > 0 || $p['layout'] > 0 ) ) {
			return sprintf( 'Hâlâ Elementor düzeninde %d sayfa var — önce taşıyın / Pivomart düzeniyle kurun.', $p['text'] + $p['layout'] );
		}
		return '';
	}

	public function list_plugins() {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		$lock = null;
		$out  = array();
		foreach ( get_plugins() as $file => $d ) {
			$dir = strtolower( dirname( $file ) === '.' ? basename( $file, '.php' ) : dirname( $file ) );
			list( $role, $hint ) = self::plugin_role( $dir );
			$locked = '';
			if ( in_array( $dir, self::PROTECTED_PLUGINS, true ) ) {
				$locked = 'Mağazanın çalışması için gerekli.';
			} elseif ( is_multisite() && is_plugin_active_for_network( $file ) ) {
				$locked = 'Ağ genelinde etkin — ağ yönetiminden değiştirilir.';
			} elseif ( 'builder' === $role ) {
				$lock   = null === $lock ? self::builder_lock() : $lock;
				$locked = $lock;
			}
			$out[] = array(
				'file'    => $file,
				'name'    => html_entity_decode( wp_strip_all_tags( (string) $d['Name'] ), ENT_QUOTES, 'UTF-8' ),
				'version' => (string) $d['Version'],
				'author'  => html_entity_decode( wp_strip_all_tags( (string) $d['Author'] ), ENT_QUOTES, 'UTF-8' ),
				'active'  => is_plugin_active( $file ),
				'role'    => $role,
				'hint'    => $hint,
				'locked'  => $locked,
			);
		}
		usort( $out, static fn( $a, $b ) => strcasecmp( $a['name'], $b['name'] ) );
		return rest_ensure_response( array( 'plugins' => $out, 'pivomart_active' => self::SLUG === get_option( 'template' ) ) );
	}

	/** { file, action: deactivate | activate | delete } — silme önce pasifler; kilitli/korumalı eklenti reddedilir. */
	public function manage_plugin( WP_REST_Request $r ) {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		$file   = (string) $r->get_param( 'file' );
		$action = (string) $r->get_param( 'action' );
		$all    = get_plugins();
		if ( ! isset( $all[ $file ] ) || ! in_array( $action, array( 'deactivate', 'activate', 'delete' ), true ) ) {
			return new WP_Error( 'vst_plugin', 'Eklenti ya da işlem geçersiz.', array( 'status' => 400 ) );
		}
		$dir = strtolower( dirname( $file ) === '.' ? basename( $file, '.php' ) : dirname( $file ) );
		if ( 'activate' !== $action ) {
			if ( in_array( $dir, self::PROTECTED_PLUGINS, true ) ) {
				return new WP_Error( 'vst_plugin', 'Bu eklenti mağazanın çalışması için gerekli.', array( 'status' => 403 ) );
			}
			if ( is_multisite() && is_plugin_active_for_network( $file ) ) {
				return new WP_Error( 'vst_plugin', 'Ağ genelinde etkin eklenti buradan değiştirilemez.', array( 'status' => 403 ) );
			}
			if ( 'builder' === self::plugin_role( $dir )[0] && '' !== ( $lock = self::builder_lock() ) ) {
				return new WP_Error( 'vst_plugin', $lock, array( 'status' => 409 ) );
			}
		}
		if ( 'activate' === $action ) {
			$res = activate_plugin( $file );
			if ( is_wp_error( $res ) ) {
				return new WP_Error( 'vst_plugin', $res->get_error_message(), array( 'status' => 500 ) );
			}
		} else {
			if ( is_plugin_active( $file ) ) {
				deactivate_plugins( $file );
			}
			if ( 'delete' === $action ) {
				require_once ABSPATH . 'wp-admin/includes/file.php';
				$res = delete_plugins( array( $file ) );
				if ( true !== $res ) {
					$msg = is_wp_error( $res ) ? $res->get_error_message() : 'Dosyalar silinemedi.';
					return new WP_Error( 'vst_plugin', 'Eklenti pasiflendi ama silinemedi: ' . $msg . ' (WordPress > Eklentiler\'den silebilirsiniz.)', array( 'status' => 500 ) );
				}
			}
		}
		delete_transient( 'vst_pm_pages_pending' );
		do_action( 'litespeed_purge_all' );
		return rest_ensure_response( array( 'ok' => true, 'file' => $file, 'action' => $action, 'active' => 'delete' !== $action && is_plugin_active( $file ) ) );
	}
}
