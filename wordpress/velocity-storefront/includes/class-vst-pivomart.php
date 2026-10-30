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
		register_rest_route( VST_REST_NS, '/pivomart/migrate-pages', array( 'methods' => 'POST', 'callback' => array( $this, 'migrate_pages' ), 'permission_callback' => $p ) );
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
				foreach ( array( 'min', 'max', 'step', 'help', 'placeholder' ) as $k ) {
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
		$skip   = array_filter( array_map( 'intval', array( get_option( 'page_on_front' ), get_option( 'woocommerce_shop_page_id' ), get_option( 'woocommerce_cart_page_id' ), get_option( 'woocommerce_checkout_page_id' ), get_option( 'woocommerce_myaccount_page_id' ) ) ) );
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
}
