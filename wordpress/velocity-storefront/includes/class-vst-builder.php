<?php
/**
 * Mağaza Kurucu REST uçları — SaaS'in "AI Niş Mağaza Kurucu"su siteyi uçtan uca kurar.
 *
 * Çekirdek WP REST (/wp/v2/pages) korumalı meta'yı (_elementor_data) yazarken update_metadata'nın
 * içindeki wp_unslash rich-text'i (tırnak/ters-eğik-çizgi) bozar. Bu sınıf sayfa + Elementor layout'unu
 * PHP tarafında DOĞRU slash'layarak yazar; ayrıca menü ve mağaza-ayar (para/vergi/kargo/WC sayfa) uçları sunar.
 *
 * Uçlar (velocity/v1):
 *   POST /page        → sayfa upsert (slug ile idempotent) + Elementor layout + ana-sayfa/şablon/WC-sayfa atama
 *   POST /menu        → birincil menü oluştur/değiştir + tema konumuna ata
 *   POST /store-setup → WooCommerce mağaza ayarları (para/ülke/vergi/kargo) + WC sayfa atama
 *
 * Yetki: manage_options (app-password ile @admin sahiptir). Kendi sunucularımızda çalışır.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Builder
 */
class VST_Builder {

	/** /page ile oluşturulan/güncellenen sayfaları işaretler → /reset yalnız bunlara (ve kurucu slug'larına) dokunur. */
	const BUILDER_META = '_vst_builder_page';
	/** Kurucunun yazdığı Elementor verisinin özeti → sonradan elle düzenlendi mi anlaşılır (guard). */
	const HASH_META = '_vst_builder_hash';

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function perm() {
		return current_user_can( 'manage_options' );
	}

	public function routes() {
		$args = array( 'permission_callback' => array( $this, 'perm' ) );
		register_rest_route( VST_REST_NS, '/page', array( array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'upsert_page' ) ) ) ) );
		register_rest_route( VST_REST_NS, '/menu', array( array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'set_menu' ) ) ) ) );
		register_rest_route( VST_REST_NS, '/store-setup', array( array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'store_setup' ) ) ) ) );
		register_rest_route( VST_REST_NS, '/reset', array( array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'reset_store' ) ) ) ) );
		register_rest_route( VST_REST_NS, '/health', array( array_merge( $args, array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'health' ) ) ) ) );
	}

	/* ============================================================ /reset */

	/**
	 * Kurucunun oluşturduğu sayfaları ÇÖPE taşı + menüleri sil — temiz kurulum için. Body: {slugs?: string[]}.
	 * Hedef: kurucu-slug'ları + /page ile oluşturulup BUILDER_META bayrağı taşıyan sayfalar (çeviri slug'ları dahil).
	 * Kalıcı silme YOK: çöpten geri alınabilir (WP çöpe atarken slug'a __trashed ekler → yeni kurulum aynı slug'ı kullanır).
	 * Ürünlere/WooCommerce ayarlarına dokunmaz.
	 */
	public function reset_store( WP_REST_Request $r ) {
		$slugs = $r->get_param( 'slugs' );
		$default = array( 'ana-sayfa', 'magaza', 'hakkimizda', 'iletisim', 'mesafeli-satis-sozlesmesi', 'on-bilgilendirme', 'gizlilik-politikasi', 'iade-ve-iptal-kosullari', 'cerez-politikasi', 'odeme-ve-teslimat', 'cok-satanlar', 'yeni-urunler', 'firsat-urunleri', 'siparis-takip' );
		$slugs = ( is_array( $slugs ) && $slugs ) ? array_map( 'sanitize_title', $slugs ) : $default;

		$ids = array();
		foreach ( array_unique( $slugs ) as $slug ) {
			$page = get_page_by_path( $slug, OBJECT, 'page' );
			if ( $page instanceof WP_Post ) {
				$ids[] = (int) $page->ID;
			}
		}
		$flagged = get_posts(
			array(
				'post_type'      => 'page',
				'post_status'    => array( 'publish', 'draft', 'private', 'pending' ),
				'meta_key'       => self::BUILDER_META, // phpcs:ignore WordPress.DB.SlowDBQuery
				'fields'         => 'ids',
				'posts_per_page' => 200,
			)
		);
		$pages = 0;
		foreach ( array_unique( array_merge( $ids, array_map( 'intval', $flagged ) ) ) as $id ) {
			if ( wp_trash_post( $id ) ) {
				++$pages;
			}
		}

		$menus = 0;
		foreach ( array( 'Ana Menü', 'Footer', 'Kategoriler', 'Üst Şerit Sol', 'Üst Şerit Sağ' ) as $name ) {
			$term = get_term_by( 'name', $name, 'nav_menu' );
			if ( $term && ! is_wp_error( $term ) ) {
				wp_delete_nav_menu( $term->term_id );
				++$menus;
			}
		}

		// Ana sayfa ayarını sıfırla (silinen sayfaya işaret etmesin) — yeni kurulum tekrar atar.
		update_option( 'show_on_front', 'posts' );
		VST_Cache::purge_all();

		return rest_ensure_response( array( 'ok' => true, 'pages' => $pages, 'menus' => $menus ) );
	}

	/** Sayfanın şu anki Elementor verisinin özeti ('' = Elementor verisi yok). */
	private static function elementor_hash( $page_id ) {
		$raw = (string) get_post_meta( $page_id, '_elementor_data', true );
		return '' === $raw ? '' : md5( $raw );
	}

	/** Kurucu bu sayfayı yazdıktan sonra Elementor verisi değişti mi? (Özet yoksa — eski kurulum — bilinemez: false.) */
	public static function manually_edited( $page_id ) {
		$stored = (string) get_post_meta( $page_id, self::HASH_META, true );
		return '' !== $stored && $stored !== self::elementor_hash( $page_id );
	}

	/* ============================================================ /health */

	/**
	 * Mağaza sağlık kontrolü (panel > Site > Tasarım > Mağaza). Her madde: key, ok, detail. Salt-okur.
	 */
	public function health() {
		$checks = array();
		$add    = static function ( $key, $ok, $detail = '' ) use ( &$checks ) {
			$checks[] = array( 'key' => $key, 'ok' => (bool) $ok, 'detail' => (string) $detail );
		};
		$theme = wp_get_theme();
		$add( 'theme', 'velocity-theme' === get_stylesheet() || 'velocity-theme' === get_template(), $theme->get( 'Name' ) . ' ' . $theme->get( 'Version' ) );
		$add( 'woocommerce', class_exists( 'WooCommerce' ), defined( 'WC_VERSION' ) ? WC_VERSION : '' );
		$add( 'elementor', defined( 'ELEMENTOR_VERSION' ), defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : '' );
		$front = (int) get_option( 'page_on_front' );
		$add( 'front_page', 'page' === get_option( 'show_on_front' ) && $front && 'publish' === get_post_status( $front ), $front ? get_the_title( $front ) : '' );
		$add( 'https', 0 === strpos( home_url(), 'https://' ), home_url() );
		$add( 'permalinks', '' !== (string) get_option( 'permalink_structure' ), (string) get_option( 'permalink_structure' ) );
		$add( 'coming_soon', 'yes' !== get_option( 'woocommerce_coming_soon' ), '' );
		$missing = array();
		foreach ( array( 'ana-sayfa', 'magaza', 'iletisim', 'hakkimizda', 'mesafeli-satis-sozlesmesi', 'on-bilgilendirme', 'gizlilik-politikasi', 'iade-ve-iptal-kosullari', 'odeme-ve-teslimat' ) as $slug ) {
			$p = get_page_by_path( $slug, OBJECT, 'page' );
			if ( ! $p || 'publish' !== $p->post_status ) {
				$missing[] = $slug;
			}
		}
		$add( 'pages', ! $missing, implode( ', ', $missing ) );
		if ( function_exists( 'wc_get_page_id' ) ) {
			$wc_missing = array();
			foreach ( array( 'shop', 'cart', 'checkout', 'myaccount' ) as $wp ) {
				$id = (int) wc_get_page_id( $wp );
				if ( $id <= 0 || 'publish' !== get_post_status( $id ) ) {
					$wc_missing[] = $wp;
				}
			}
			$add( 'wc_pages', ! $wc_missing, implode( ', ', $wc_missing ) );
			$gateways = function_exists( 'WC' ) && WC()->payment_gateways() ? array_keys( WC()->payment_gateways()->get_available_payment_gateways() ) : array();
			$add( 'payments', count( $gateways ) > 0, implode( ', ', $gateways ) );
			$zones = class_exists( 'WC_Shipping_Zones' ) ? WC_Shipping_Zones::get_zones() : array();
			$methods = 0;
			foreach ( $zones as $z ) {
				$methods += count( isset( $z['shipping_methods'] ) ? $z['shipping_methods'] : array() );
			}
			$add( 'shipping', $methods > 0, (string) $methods );
		}
		$locs = get_nav_menu_locations();
		$add( 'menu', ! empty( $locs['primary'] ), '' );
		$smtp = get_option( 'vst_smtp', array() );
		$add( 'smtp', is_array( $smtp ) && ! empty( $smtp['enabled'] ) && ! empty( $smtp['host'] ), '' );
		$edited = array();
		foreach ( array( 'ana-sayfa', 'iletisim', 'cok-satanlar', 'yeni-urunler', 'firsat-urunleri' ) as $slug ) {
			$p = get_page_by_path( $slug, OBJECT, 'page' );
			if ( $p && self::manually_edited( $p->ID ) ) {
				$edited[] = $slug;
			}
		}
		return rest_ensure_response(
			array(
				'ok'              => true,
				'plugin_version'  => defined( 'VST_VERSION' ) ? VST_VERSION : '',
				'checks'          => $checks,
				'manually_edited' => $edited,
			)
		);
	}

	/* ============================================================ /page */

	/**
	 * Sayfa upsert: slug ile bul-veya-oluştur; başlık/içerik + (opsiyonel) Elementor layout + bayraklar.
	 *
	 * Body: {slug, title, content?, status?, template?, elementor_data?, is_front?, is_posts_page?, wc_page?}
	 *   template: 'canvas' | 'header_footer' | 'theme' | 'default'
	 *   elementor_data: dizi VEYA JSON string (Elementor section/widget ağacı)
	 *   wc_page: 'shop'|'cart'|'checkout'|'myaccount'|'terms' → bu sayfayı ilgili WooCommerce sayfası yap
	 */
	public function upsert_page( WP_REST_Request $r ) {
		$title = sanitize_text_field( (string) $r->get_param( 'title' ) );
		$slug  = sanitize_title( (string) $r->get_param( 'slug' ) );
		if ( '' === $slug && '' === $title ) {
			return new WP_Error( 'vst_bad_input', 'slug veya title zorunlu', array( 'status' => 400 ) );
		}
		if ( '' === $slug ) {
			$slug = sanitize_title( $title );
		}
		if ( '' === $title ) {
			$title = $slug;
		}

		$status = (string) $r->get_param( 'status' );
		$status = in_array( $status, array( 'publish', 'draft', 'private' ), true ) ? $status : 'publish';
		$content = (string) $r->get_param( 'content' );

		$existing = get_page_by_path( $slug, OBJECT, 'page' );
		// guard=true: kurucunun önceki yazımından sonra sayfa Elementor'da ELLE düzenlendiyse EZME (409). force ile ezilir.
		if ( $existing instanceof WP_Post && $r->get_param( 'guard' ) && ! $r->get_param( 'force' ) && self::manually_edited( $existing->ID ) ) {
			return new WP_Error( 'vst_modified', 'Sayfa kurulumdan sonra elle düzenlenmiş; üzerine yazmak için onay gerekli.', array( 'status' => 409, 'page_id' => (int) $existing->ID, 'modified' => get_post_modified_time( 'c', true, $existing ) ) );
		}
		$postarr  = array(
			'post_type'    => 'page',
			'post_name'    => $slug,
			'post_title'   => $title,
			'post_status'  => $status,
			'post_content' => wp_kses_post( $content ),
			// page_template='default' ZORUNLU: wp_update_post mevcut sayfanın _wp_page_template'ini (ör. önceki
			// kurulumdan elementor_header_footer.php) merge edip DOĞRULAR; o şablon o an kayıtlı değilse
			// "Invalid page template" (500) döner. 'default' ile doğrulama atlanır; gerçek şablonu apply_template yazar.
			'page_template' => 'default',
		);
		if ( $existing instanceof WP_Post ) {
			$postarr['ID'] = $existing->ID;
			$page_id       = wp_update_post( wp_slash( $postarr ), true );
			$created       = false;
		} else {
			$page_id = wp_insert_post( wp_slash( $postarr ), true );
			$created = true;
		}
		if ( is_wp_error( $page_id ) ) {
			return new WP_Error( 'vst_save_failed', $page_id->get_error_message(), array( 'status' => 500 ) );
		}

		$this->apply_template( $page_id, (string) $r->get_param( 'template' ) );
		$this->apply_elementor( $page_id, $r->get_param( 'elementor_data' ) );
		update_post_meta( $page_id, self::BUILDER_META, 1 ); // /reset yalnız kurucu sayfalarını hedeflesin
		update_post_meta( $page_id, self::HASH_META, self::elementor_hash( $page_id ) );

		if ( $r->get_param( 'is_front' ) ) {
			update_option( 'show_on_front', 'page' );
			update_option( 'page_on_front', $page_id );
		}
		if ( $r->get_param( 'is_posts_page' ) ) {
			update_option( 'show_on_front', 'page' );
			update_option( 'page_for_posts', $page_id );
		}
		// Sayfa başlığını gizle (Astra) — Elementor ana sayfada hero zaten H1; tema başlık çubuğu çift-H1 yapardı.
		if ( $r->get_param( 'hide_title' ) ) {
			update_post_meta( $page_id, 'site-post-title', 'disabled' );
			update_post_meta( $page_id, 'ast-hfb-above-header-display', 'disabled' );
		}
		$this->assign_wc_page( (string) $r->get_param( 'wc_page' ), $page_id );

		VST_Cache::purge_post( $page_id );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'page_id' => (int) $page_id,
				'slug'    => get_post_field( 'post_name', $page_id ),
				'url'     => get_permalink( $page_id ),
				'created' => $created,
			)
		);
	}

	/** Sayfa şablonu (Elementor Canvas / Header-Footer / tema). Yalnız tema/Elementor'un KAYITLI sunduğu
	 *  şablonu uygular; kayıtlı değilse varsayılana düşer (geçersiz şablon hatası + boş render önlenir —
	 *  Elementor içeriği the_content ile yine render eder). */
	private function apply_template( $page_id, $template ) {
		$map = array(
			'canvas'        => 'elementor_canvas.php',
			'header_footer' => 'elementor_header_footer.php',
			'theme'         => '',
			'default'       => '',
		);
		if ( '' === $template || ! isset( $map[ $template ] ) ) {
			return;
		}
		$tpl = $map[ $template ];
		if ( '' === $tpl ) {
			delete_post_meta( $page_id, '_wp_page_template' );
			return;
		}
		$available = wp_get_theme()->get_page_templates( get_post( $page_id ), 'page' );
		if ( is_array( $available ) && isset( $available[ $tpl ] ) ) {
			update_post_meta( $page_id, '_wp_page_template', $tpl );
		} else {
			delete_post_meta( $page_id, '_wp_page_template' ); // kayıtlı değil → varsayılan (Elementor yine render eder)
		}
	}

	/**
	 * Elementor layout meta'sını DOĞRU yaz.
	 *
	 * _elementor_data korumalı meta; update_metadata değeri içeride wp_unslash eder → rich-text'teki
	 * `\"` gibi kaçışlar bozulur. Bu yüzden JSON'u JSON_UNESCAPED_UNICODE (Türkçe ham UTF-8, \uXXXX yok)
	 * ile üretip wp_slash ile koruyoruz. Çekirdek REST /wp/v2/pages meta yolunun aksine burada kayıp olmaz.
	 */
	private function apply_elementor( $page_id, $data ) {
		if ( null === $data || '' === $data ) {
			// Sayfa DAHA ÖNCE Elementor olarak kurulduysa meta KALIR → Elementor `the_content`'i ele geçirip
			// düz post_content'i (ör. {{degisken}}'li sözleşme şablonu) GÖRMEZDEN gelir; sözleşme modalı + ön-yüz
			// eski/boş Elementor çıktısını gösterir. Düz-içerik sayfası (yasal) yeniden basılınca Elementor izlerini
			// TEMİZLE ki the_content gerçek metni döndürsün.
			if ( get_post_meta( $page_id, '_elementor_edit_mode', true ) ) {
				delete_post_meta( $page_id, '_elementor_data' );
				delete_post_meta( $page_id, '_elementor_edit_mode' );
				delete_post_meta( $page_id, '_elementor_template_type' );
				delete_post_meta( $page_id, '_elementor_version' );
				if ( class_exists( '\Elementor\Plugin' ) ) {
					$el = \Elementor\Plugin::instance();
					if ( isset( $el->files_manager ) && method_exists( $el->files_manager, 'clear_cache' ) ) {
						$el->files_manager->clear_cache();
					}
				}
			}
			return;
		}
		if ( is_string( $data ) ) {
			$decoded = json_decode( $data, true );
			$json    = ( is_array( $decoded ) ) ? wp_json_encode( $decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) : null;
		} elseif ( is_array( $data ) ) {
			$json = wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		} else {
			$json = null;
		}
		if ( ! is_string( $json ) || '' === $json ) {
			return; // geçersiz layout — sessizce atla (sayfa yine de metin içeriğiyle kaydedildi)
		}

		update_post_meta( $page_id, '_elementor_data', wp_slash( $json ) );
		update_post_meta( $page_id, '_elementor_edit_mode', 'builder' );
		update_post_meta( $page_id, '_elementor_template_type', 'wp-page' );
		update_post_meta( $page_id, '_elementor_version', defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : '3.20.0' );

		// Elementor aktifse bu sayfanın üretilmiş CSS'ini temizle → yeni layout render edilsin.
		if ( class_exists( '\Elementor\Plugin' ) ) {
			$el = \Elementor\Plugin::instance();
			if ( isset( $el->files_manager ) && method_exists( $el->files_manager, 'clear_cache' ) ) {
				$el->files_manager->clear_cache();
			}
		}
	}

	/** Bu sayfayı bir WooCommerce sistem sayfası yap (shop/cart/checkout/myaccount/terms). */
	private function assign_wc_page( $which, $page_id ) {
		if ( '' === $which ) {
			return;
		}
		$map = array(
			'shop'      => 'woocommerce_shop_page_id',
			'cart'      => 'woocommerce_cart_page_id',
			'checkout'  => 'woocommerce_checkout_page_id',
			'myaccount' => 'woocommerce_myaccount_page_id',
			'terms'     => 'woocommerce_terms_page_id',
		);
		if ( isset( $map[ $which ] ) ) {
			update_option( $map[ $which ], (int) $page_id );
		}
	}

	/* ============================================================ /menu */

	/**
	 * Birincil menüyü oluştur/değiştir (adına göre bul-veya-oluştur; öğeleri sıfırdan yaz) + tema konumuna ata.
	 *
	 * Body: {name?, location?, items:[{title, page_id?|slug?|url?}]}
	 *   location: tema menü konumu slug'ı (varsayılan 'primary' — Astra).
	 */
	public function set_menu( WP_REST_Request $r ) {
		$name  = sanitize_text_field( (string) $r->get_param( 'name' ) );
		$name  = '' !== $name ? $name : 'Ana Menü';
		$items = $r->get_param( 'items' );
		if ( ! is_array( $items ) ) {
			return new WP_Error( 'vst_bad_input', 'items dizisi bekleniyor', array( 'status' => 400 ) );
		}

		$term = get_term_by( 'name', $name, 'nav_menu' );
		if ( $term && ! is_wp_error( $term ) ) {
			$menu_id = (int) $term->term_id;
			// Öğeleri sıfırla (idempotent — SaaS her push'ta menüyü baştan kurar).
			foreach ( wp_get_nav_menu_items( $menu_id ) ?: array() as $it ) {
				wp_delete_post( $it->ID, true );
			}
		} else {
			$menu_id = wp_create_nav_menu( $name );
			if ( is_wp_error( $menu_id ) ) {
				return new WP_Error( 'vst_menu_failed', $menu_id->get_error_message(), array( 'status' => 500 ) );
			}
		}

		$added = 0;
		$keyed = array(); // 'key' => menü öğesi id (alt öğeleri bağlamak için)
		foreach ( $items as $item ) {
			$title = isset( $item['title'] ) ? sanitize_text_field( (string) $item['title'] ) : '';
			if ( '' === $title ) {
				continue;
			}
			$menu_item = array(
				'menu-item-title'  => $title,
				'menu-item-status' => 'publish',
			);
			if ( ! empty( $item['page_id'] ) ) {
				$menu_item['menu-item-type']      = 'post_type';
				$menu_item['menu-item-object']    = 'page';
				$menu_item['menu-item-object-id'] = (int) $item['page_id'];
			} elseif ( ! empty( $item['slug'] ) ) {
				$page = get_page_by_path( sanitize_title( (string) $item['slug'] ), OBJECT, 'page' );
				if ( ! $page ) {
					continue;
				}
				$menu_item['menu-item-type']      = 'post_type';
				$menu_item['menu-item-object']    = 'page';
				$menu_item['menu-item-object-id'] = (int) $page->ID;
			} elseif ( ! empty( $item['term_id'] ) || ! empty( $item['category'] ) ) {
				// Ürün kategorisi öğesi (Kategoriler mega-menüsü buradan kurulur).
				$tax = isset( $item['taxonomy'] ) ? sanitize_key( (string) $item['taxonomy'] ) : 'product_cat';
				if ( ! taxonomy_exists( $tax ) ) {
					continue;
				}
				if ( ! empty( $item['term_id'] ) ) {
					$term = get_term( (int) $item['term_id'], $tax );
				} else {
					$cat_name = sanitize_text_field( (string) $item['category'] );
					$term     = get_term_by( 'name', $cat_name, $tax );
					// Term YOKSA oluştur → menü boş kalmaz (ürünler henüz bu kategoriye atanmamış olsa
					// bile satıcı kategoriyi görür; ürün ataması ayrı akıştan gelir).
					if ( ! $term || is_wp_error( $term ) ) {
						$created = wp_insert_term( $cat_name, $tax );
						if ( ! is_wp_error( $created ) && ! empty( $created['term_id'] ) ) {
							$term = get_term( (int) $created['term_id'], $tax );
						}
					}
				}
				if ( ! $term || is_wp_error( $term ) ) {
					continue;
				}
				$menu_item['menu-item-type']      = 'taxonomy';
				$menu_item['menu-item-object']    = $tax;
				$menu_item['menu-item-object-id'] = (int) $term->term_id;
			} elseif ( ! empty( $item['url'] ) ) {
				$menu_item['menu-item-type'] = 'custom';
				$menu_item['menu-item-url']  = esc_url_raw( (string) $item['url'] );
			} else {
				continue;
			}
			// Alt öğe: üst öğenin bu turda oluşturulan id'si (SaaS 'parent_key' ile eşler).
			if ( ! empty( $item['parent_key'] ) && isset( $keyed[ (string) $item['parent_key'] ] ) ) {
				$menu_item['menu-item-parent-id'] = (int) $keyed[ (string) $item['parent_key'] ];
			}
			$res = wp_update_nav_menu_item( $menu_id, 0, $menu_item );
			if ( ! is_wp_error( $res ) ) {
				++$added;
				if ( ! empty( $item['key'] ) ) {
					$keyed[ (string) $item['key'] ] = (int) $res;
				}
			}
		}

		// Tema menü konumuna ata (varsayılan 'primary'). Aktif tema bu slug'ı kaydetmiyorsa (blok tema ya da
		// farklı adlandırma) menü OLUŞUR ama görünmezdi → kayıtlı ilk konuma düş, kullanılan konumu geri döndür.
		$location   = sanitize_key( (string) $r->get_param( 'location' ) );
		$location   = '' !== $location ? $location : 'primary';
		$registered = array_keys( (array) get_registered_nav_menus() );
		// Tema bu konumu KAYDETMİYORSA atama YAPMA — yoksa "ilk konuma düş" mantığı footer menüsünü
		// header (primary) konumuna atayıp header menüsünü ezerdi. Menü yine oluşur; sadece atanmaz.
		// Menüde HİÇ öğe yoksa konuma atama: boş menü, temanın otomatik kategori-ağacı yedeğini bastırır
		// ve mega-menü bomboş render olurdu (has_nav_menu true ama wp_nav_menu boş çıkar).
		$assigned = 0 < $added && in_array( $location, $registered, true );
		if ( $assigned ) {
			$locations = get_theme_mod( 'nav_menu_locations' );
			$locations = is_array( $locations ) ? $locations : array();
			$locations[ $location ] = $menu_id;
			set_theme_mod( 'nav_menu_locations', $locations );
		}

		VST_Cache::purge_all();

		return rest_ensure_response(
			array(
				'ok'       => true,
				'menu_id'  => (int) $menu_id,
				'items'    => $added,
				'location' => $location,
				'assigned' => $assigned,
			)
		);
	}

	/**
	 * WooCommerce'in varsayılan ürün kategorisini yeniden adlandır (yalnız hâlâ "Uncategorized" ise).
	 * SLUG'a dokunulmaz — mevcut kategori bağlantıları kırılmasın.
	 */
	private function rename_default_product_cat( $name ) {
		if ( ! taxonomy_exists( 'product_cat' ) ) {
			return false;
		}
		$id = (int) get_option( 'default_product_cat' );
		if ( ! $id ) {
			return false;
		}
		$term = get_term( $id, 'product_cat' );
		if ( ! $term || is_wp_error( $term ) ) {
			return false;
		}
		if ( 'uncategorized' !== $term->slug ) {
			return false; // satıcı özelleştirmiş → dokunma
		}
		$res = wp_update_term( $id, 'product_cat', array( 'name' => $name ) );
		return ! is_wp_error( $res );
	}

	/* ============================================================ dil */

	/**
	 * Site dilini ayarla + çeviri paketlerini indir.
	 *
	 * Çekirdek dil paketi indirilir, WPLANG yazılır, sonra eklenti/tema (WooCommerce dahil) çeviri
	 * paketleri güncellenir — sıralama önemli: çeviri API'si hangi dili indireceğini WPLANG'den okur.
	 *
	 * KRİTİK: Paket indirilemese bile WPLANG YİNE yazılır. Aksi halde ("indirilemedi → return ''")
	 * site `en_US` kalıyordu ve temamızın kendi tr_TR.mo'su ZIP'e GÖMÜLÜ olmasına rağmen yüklenmiyordu
	 * → footer başlıkları/buton adları dahil tüm mağaza İngilizce görünüyordu. WPLANG=tr_TR olunca
	 * gömülü tema .mo'su yüklenir (tema Türkçe); WooCommerce çekirdeği için temada gettext güvenlik-ağı
	 * var. Çekirdek/WC paketleri ayrıca indirilmeye çalışılır ama başarısızlık İngilizceye düşürmez.
	 *
	 * @param string $locale Örn. tr_TR. 'en_US' → WPLANG boşaltılır (çekirdek varsayılanı).
	 * @return string Uygulanan yerel ad; geçersiz locale ise ''.
	 */
	private function apply_language( $locale ) {
		$locale = preg_replace( '/[^A-Za-z_]/', '', $locale );
		if ( '' === $locale ) {
			return '';
		}
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/translation-install.php';

		// Çekirdek dil paketini indirmeyi DENE — başarısızlığı YUT (WPLANG yine yazılır, aşağıya bak).
		if ( 'en_US' !== $locale && ! in_array( $locale, get_available_languages(), true )
			&& function_exists( 'wp_can_install_language_pack' ) && wp_can_install_language_pack() ) {
			wp_download_language_pack( $locale );
		}

		update_option( 'WPLANG', 'en_US' === $locale ? '' : $locale );

		// Eklenti/tema çevirileri ayrı paketlerdir (WooCommerce metinleri burada gelir).
		$this->update_translation_packs();

		return $locale;
	}

	/** Eklenti/tema dil paketlerini güncelle (WPLANG yazıldıktan SONRA çağrılmalı). */
	private function update_translation_packs() {
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
		require_once ABSPATH . 'wp-admin/includes/update.php';
		require_once ABSPATH . 'wp-admin/includes/plugin.php';

		// Güncelleme transient'leri yeni dile göre tazelensin (çeviri listesi oradan okunur).
		if ( function_exists( 'wp_version_check' ) ) {
			wp_version_check( array(), true );
		}
		if ( function_exists( 'wp_update_plugins' ) ) {
			wp_update_plugins();
		}
		if ( function_exists( 'wp_update_themes' ) ) {
			wp_update_themes();
		}
		$updates = function_exists( 'wp_get_translation_updates' ) ? wp_get_translation_updates() : array();
		if ( ! $updates ) {
			return;
		}
		$upgrader = new Language_Pack_Upgrader( new Automatic_Upgrader_Skin() );
		$upgrader->bulk_upgrade( $updates );
	}

	/* ============================================================ /store-setup */

	/**
	 * WooCommerce mağaza ayarları + kargo + WC sayfa atama (tek çağrı).
	 *
	 * Body: {tr_defaults?, currency?, currency_pos?, country?, state?, address?, city?, postcode?,
	 *        calc_taxes?, prices_include_tax?, shipping?:{flat_cost, free_min}, bacs?:{accounts:[{account_name,bank_name,iban,bic?}]},
	 *        wc_pages?:{shop,cart,checkout,myaccount,terms},
	 *        logo_media_id?, favicon_media_id?}
	 */
	public function store_setup( WP_REST_Request $r ) {
		$applied = array();

		// Kalıcı bağlantılar (istek — TR SEO-dostu, idempotent her kurulumda sabitlenir):
		//   • WP yapısı: "Yazı adı" (/%postname%/) — taze WP 'Plain' gelir, /magaza gibi URL'ler 404 olur.
		//   • Blog kategori/etiket tabanı: blog-kategori / blog-etiket (ürün taksonomisiyle çakışmasın).
		//   • WooCommerce: ürün tabanı /urun, ürün kategori tabanı 'kategori', ürün etiket tabanı 'etiket'.
		// Sonda tek sefer flush → yeni tabanlar sonraki isteklerde 404 vermeden çalışır.
		global $wp_rewrite;
		if ( '/%postname%/' !== (string) get_option( 'permalink_structure' ) ) {
			update_option( 'permalink_structure', '/%postname%/' );
		}
		update_option( 'category_base', 'blog-kategori' );
		update_option( 'tag_base', 'blog-etiket' );
		if ( class_exists( 'WooCommerce' ) ) {
			// Alt yapı Türkçe → ürün tabanı 'urun'. category/tag base başında '/' YOK (WC ön ek eklemez → /kategori/... yerine düz).
			update_option( 'woocommerce_permalinks', array(
				'product_base'           => '/urun',
				'category_base'          => 'kategori',
				'tag_base'               => 'etiket',
				'attribute_base'         => '',
				'use_verbose_page_rules' => false,
			) );
			$applied[] = 'wc_permalinks';
		}
		if ( $wp_rewrite instanceof WP_Rewrite ) {
			$wp_rewrite->set_permalink_structure( '/%postname%/' );
			$wp_rewrite->flush_rules( false );
		} else {
			flush_rewrite_rules( false );
		}
		$applied[] = 'permalinks';

		// Site dili — WooCommerce/çekirdek metinleri ("Add to cart", "in stock"…) seçilen dilde çıksın.
		// WP-seviyesi; WooCommerce pasifken de uygulanır.
		$language = $r->get_param( 'language' );
		if ( null !== $language ) {
			$done = $this->apply_language( (string) $language );
			if ( '' !== $done ) {
				$applied[] = 'language:' . $done;
			}
		}

		if ( ! class_exists( 'WooCommerce' ) ) {
			return rest_ensure_response( array( 'ok' => true, 'applied' => $applied, 'note' => 'WooCommerce pasif — yalnız kalıcı bağlantılar uygulandı' ) );
		}

		// WooCommerce 8.3+ "Mağazanı Başlat": yeni kurulum 'coming_soon'=yes gelir → site "Çok Yakında"
		// perde arkasında kalır, ürünler görünmez. Sihirbaz coming_soon gönderirse onu uygula; yoksa herkese aç.
		$coming_soon = (bool) $r->get_param( 'coming_soon' );
		update_option( 'woocommerce_coming_soon', $coming_soon ? 'yes' : 'no' );
		update_option( 'woocommerce_store_pages_only', 'no' );
		$applied[] = $coming_soon ? 'coming_soon' : 'store_live';

		// Site logosu (Astra + çekirdek tema `custom_logo` theme-mod kullanır).
		// Parametre GÖNDERİLMİŞSE: geçerli görsel → uygula; 0/geçersiz → KALDIR (mağaza adı yedeği devreye girer).
		// Parametre hiç yoksa (null) dokunma. Panelden logo kaldırınca 0 gelir; aksi halde eski logo sitede kalırdı.
		$logo_raw = $r->get_param( 'logo_media_id' );
		if ( null !== $logo_raw ) {
			$logo_id = (int) $logo_raw;
			if ( $logo_id > 0 && get_post( $logo_id ) ) {
				set_theme_mod( 'custom_logo', $logo_id );
				$applied[] = 'logo';
			} else {
				remove_theme_mod( 'custom_logo' );
				$applied[] = 'logo_cleared';
			}
		}

		// Site faviconu (WP çekirdek `site_icon` option → tarayıcı sekmesi + ana ekran ikonu).
		// Aynı mantık: gönderilmiş 0/geçersiz → kaldır; parametre yoksa dokunma.
		$favicon_raw = $r->get_param( 'favicon_media_id' );
		if ( null !== $favicon_raw ) {
			$favicon_id = (int) $favicon_raw;
			if ( $favicon_id > 0 && get_post( $favicon_id ) ) {
				update_option( 'site_icon', $favicon_id );
				$applied[] = 'favicon';
			} else {
				update_option( 'site_icon', 0 );
				$applied[] = 'favicon_cleared';
			}
		}

		if ( $r->get_param( 'tr_defaults' ) ) {
			update_option( 'woocommerce_currency', 'TRY' );
			update_option( 'woocommerce_currency_pos', 'left' );
			update_option( 'woocommerce_default_country', 'TR' );
			update_option( 'woocommerce_allowed_countries', 'specific' );
			update_option( 'woocommerce_specific_allowed_countries', array( 'TR' ) );
			update_option( 'woocommerce_calc_taxes', 'yes' );
			update_option( 'woocommerce_prices_include_tax', 'yes' );
			update_option( 'woocommerce_price_num_decimals', 2 );
			// WooCommerce'in varsayılan "Uncategorized" kategorisi ürün detayında/breadcrumb'da
			// İngilizce görünüyor (terim adı DB'de sabittir, çeviri paketi bunu değiştirmez).
			if ( $this->rename_default_product_cat( 'Genel' ) ) {
				$applied[] = 'default_cat';
			}
			$applied[] = 'tr_defaults';
		}

		$currency = $r->get_param( 'currency' );
		if ( null !== $currency ) {
			update_option( 'woocommerce_currency', strtoupper( sanitize_text_field( (string) $currency ) ) );
			$applied[] = 'currency';
		}
		$pos = $r->get_param( 'currency_pos' );
		if ( null !== $pos && in_array( (string) $pos, array( 'left', 'right', 'left_space', 'right_space' ), true ) ) {
			update_option( 'woocommerce_currency_pos', (string) $pos );
		}
		$country = $r->get_param( 'country' );
		if ( null !== $country ) {
			$c     = strtoupper( sanitize_text_field( (string) $country ) );
			$state = sanitize_text_field( (string) $r->get_param( 'state' ) );
			update_option( 'woocommerce_default_country', '' !== $state ? $c . ':' . $state : $c );
		}
		foreach ( array( 'address' => 'woocommerce_store_address', 'city' => 'woocommerce_store_city', 'postcode' => 'woocommerce_store_postcode' ) as $p => $opt ) {
			$v = $r->get_param( $p );
			if ( null !== $v ) {
				update_option( $opt, sanitize_text_field( (string) $v ) );
			}
		}
		if ( null !== $r->get_param( 'calc_taxes' ) ) {
			update_option( 'woocommerce_calc_taxes', $r->get_param( 'calc_taxes' ) ? 'yes' : 'no' );
		}
		if ( null !== $r->get_param( 'prices_include_tax' ) ) {
			update_option( 'woocommerce_prices_include_tax', $r->get_param( 'prices_include_tax' ) ? 'yes' : 'no' );
		}

		// Kargo: "Türkiye" bölgesi + sabit/ücretsiz yöntemleri (yoksa).
		$shipping = $r->get_param( 'shipping' );
		if ( is_array( $shipping ) && class_exists( 'WC_Shipping_Zone' ) ) {
			$flat = isset( $shipping['flat_cost'] ) ? sanitize_text_field( (string) $shipping['flat_cost'] ) : '';
			$free = isset( $shipping['free_min'] ) ? sanitize_text_field( (string) $shipping['free_min'] ) : '';
			if ( '' !== $flat || '' !== $free ) {
				$this->ensure_tr_shipping( $flat, $free );
				$applied[] = 'shipping';
			}
		}

		// Havale/EFT (BACS): hesaplar + ödeme yöntemini aç. Pivomart "Banka hesapları" sayfası ve sipariş e-postası bunları gösterir.
		// Yalnız gövdede "bacs" varsa; boş hesap listesi mevcut hesaplara dokunmaz.
		$bacs = $r->get_param( 'bacs' );
		if ( is_array( $bacs ) && ! empty( $bacs['accounts'] ) && is_array( $bacs['accounts'] ) ) {
			$accounts = array();
			foreach ( array_slice( $bacs['accounts'], 0, 10 ) as $a ) {
				$iban = strtoupper( preg_replace( '/\s+/', '', (string) ( $a['iban'] ?? '' ) ) );
				if ( ! preg_match( '/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/', $iban ) ) {
					continue;
				}
				$accounts[] = array(
					'account_name'   => sanitize_text_field( (string) ( $a['account_name'] ?? '' ) ),
					'account_number' => sanitize_text_field( (string) ( $a['account_number'] ?? '' ) ),
					'bank_name'      => sanitize_text_field( (string) ( $a['bank_name'] ?? '' ) ),
					'sort_code'      => '',
					'iban'           => $iban,
					'bic'            => sanitize_text_field( (string) ( $a['bic'] ?? '' ) ),
				);
			}
			if ( $accounts ) {
				update_option( 'woocommerce_bacs_accounts', $accounts );
				$set            = (array) get_option( 'woocommerce_bacs_settings', array() );
				$set['enabled'] = 'yes';
				if ( empty( $set['title'] ) ) {
					$set['title'] = 'Havale / EFT';
				}
				update_option( 'woocommerce_bacs_settings', $set );
				$applied[] = 'bacs';
			}
		}

		// WC sistem sayfa atamaları (SaaS /page'den dönen id'leri geçer).
		$wc_pages = $r->get_param( 'wc_pages' );
		if ( is_array( $wc_pages ) ) {
			foreach ( array( 'shop', 'cart', 'checkout', 'myaccount', 'terms' ) as $key ) {
				if ( ! empty( $wc_pages[ $key ] ) ) {
					$this->assign_wc_page( $key, (int) $wc_pages[ $key ] );
				}
			}
			$applied[] = 'wc_pages';
		}

		// Sayfa başına ürün (SaaS sihirbazından) → vst_settings.shop_per_page (tema loop_shop_per_page okur).
		$ppp = $r->get_param( 'products_per_page' );
		if ( null !== $ppp && '' !== $ppp ) {
			$vst = get_option( 'vst_settings', array() );
			if ( ! is_array( $vst ) ) {
				$vst = array();
			}
			$vst['shop_per_page'] = max( 1, min( 96, (int) $ppp ) );
			update_option( 'vst_settings', $vst );
			$applied[] = 'per_page';
		}

		// Mağaza filtreleri (SaaS sihirbazı) → vst_settings: AJAX gezinme + opt-in filtre grupları (tema inc/filters.php okur).
		$sf = $r->get_param( 'shop_filters' );
		if ( is_array( $sf ) ) {
			$vst = get_option( 'vst_settings', array() );
			if ( ! is_array( $vst ) ) {
				$vst = array();
			}
			$vst['shop_ajax'] = ! array_key_exists( 'ajax', $sf ) || ! empty( $sf['ajax'] );
			foreach ( array( 'stock', 'price', 'attributes' ) as $k ) {
				$vst[ 'filter_' . $k ] = ! empty( $sf[ $k ] );
			}
			update_option( 'vst_settings', $vst );
			$applied[] = 'shop_filters';
		}

		// Site-bazı Özel CSS → vst_settings.custom_css (wp_head'e basılır). Boş string = temizle.
		$ccss = $r->get_param( 'custom_css' );
		if ( null !== $ccss ) {
			$vst = get_option( 'vst_settings', array() );
			if ( ! is_array( $vst ) ) {
				$vst = array();
			}
			// <style> kaçışını engelle (CSS'te < nadir); esc_html KULLANMA — tırnak/&'i bozar. 60KB tavan.
			$vst['custom_css'] = substr( wp_strip_all_tags( (string) $ccss ), 0, 60000 );
			update_option( 'vst_settings', $vst );
			$applied[] = 'custom_css';
		}

		// SATICI (firma) bilgileri → vst_settings['seller'] — sözleşme motoru {{satici_*}} değişkenlerinde kullanır.
		$seller = $r->get_param( 'seller' );
		if ( is_array( $seller ) ) {
			$vst = get_option( 'vst_settings', array() );
			if ( ! is_array( $vst ) ) {
				$vst = array();
			}
			$clean = array();
			foreach ( array( 'unvan', 'adres', 'telefon', 'mersis', 'vergi_no', 'vergi_dairesi', 'eposta', 'web', 'cagri_merkezi', 'iade_kargo' ) as $k ) {
				if ( isset( $seller[ $k ] ) ) {
					$clean[ $k ] = sanitize_text_field( (string) $seller[ $k ] );
				}
			}
			$vst['seller'] = $clean;
			update_option( 'vst_settings', $vst );
			$applied[] = 'seller';
		}

		// Footer config (SaaS sihirbazından) → vst_footer option.
		$footer = $r->get_param( 'footer' );
		if ( is_array( $footer ) ) {
			$clean = array();
			foreach ( array( 'about', 'address', 'hours' ) as $k ) {
				if ( isset( $footer[ $k ] ) ) {
					$clean[ $k ] = sanitize_textarea_field( (string) $footer[ $k ] );
				}
			}
			if ( isset( $footer['copyright'] ) ) {
				$clean['copyright'] = sanitize_text_field( (string) $footer['copyright'] );
			}
			if ( isset( $footer['email'] ) ) {
				$clean['email'] = sanitize_email( (string) $footer['email'] );
			}
			if ( isset( $footer['phones'] ) && is_array( $footer['phones'] ) ) {
				$clean['phones'] = array_values( array_filter( array_map( 'sanitize_text_field', $footer['phones'] ) ) );
			}
			if ( isset( $footer['social'] ) && is_array( $footer['social'] ) ) {
				$clean['social'] = array();
				foreach ( $footer['social'] as $s ) {
					if ( ! empty( $s['url'] ) ) {
						$clean['social'][] = array( 'type' => sanitize_key( $s['type'] ?? '' ), 'url' => esc_url_raw( $s['url'] ) );
					}
				}
			}
			$cur = get_option( VST_Footer::OPTION, array() );
			update_option( VST_Footer::OPTION, array_merge( is_array( $cur ) ? $cur : array(), $clean ) );
			$applied[] = 'footer';
		}

		// Header config → vst_header option.
		$header = $r->get_param( 'header' );
		if ( is_array( $header ) ) {
			$clean = array();
			foreach ( array( 'sticky', 'show_wishlist', 'show_search', 'show_compare' ) as $k ) {
				if ( isset( $header[ $k ] ) ) {
					$clean[ $k ] = (bool) $header[ $k ];
				}
			}
			foreach ( array( 'cats_label', 'search_placeholder' ) as $k ) {
				if ( isset( $header[ $k ] ) ) {
					$clean[ $k ] = sanitize_text_field( (string) $header[ $k ] );
				}
			}
			$cur = get_option( VST_Header::OPTION, array() );
			update_option( VST_Header::OPTION, array_merge( is_array( $cur ) ? $cur : array(), $clean ) );
			$applied[] = 'header';
		}

		VST_Cache::purge_all();

		return rest_ensure_response( array( 'ok' => true, 'applied' => $applied ) );
	}

	/** "Türkiye" kargo bölgesi + sabit/ücretsiz yöntemleri (yoksa) oluştur. */
	private function ensure_tr_shipping( $flat_cost, $free_min ) {
		$zone = null;
		foreach ( WC_Shipping_Zones::get_zones() as $z ) {
			if ( 'Türkiye' === $z['zone_name'] ) {
				$zone = new WC_Shipping_Zone( $z['zone_id'] );
				break;
			}
		}
		if ( ! $zone ) {
			$zone = new WC_Shipping_Zone();
			$zone->set_zone_name( 'Türkiye' );
			$zone->add_location( 'TR', 'country' );
			$zone->save();
		}
		// VARSA güncelle, YOKSA ekle (yalnız-ekle olsaydı fiyat değişimleri sessizce yok sayılırdı).
		$flat_iid = 0;
		$free_iid = 0;
		foreach ( $zone->get_shipping_methods() as $iid => $m ) {
			if ( 'flat_rate' === $m->id && ! $flat_iid ) {
				$flat_iid = (int) $iid;
			}
			if ( 'free_shipping' === $m->id && ! $free_iid ) {
				$free_iid = (int) $iid;
			}
		}
		if ( '' !== $flat_cost ) {
			if ( ! $flat_iid ) {
				$flat_iid = $zone->add_shipping_method( 'flat_rate' );
			}
			$s = get_option( 'woocommerce_flat_rate_' . $flat_iid . '_settings', array() );
			$s = is_array( $s ) ? $s : array();
			$s = array_merge( array( 'title' => __( 'Kargo', 'velocity-storefront' ), 'tax_status' => 'taxable' ), $s );
			$s['cost'] = $flat_cost;
			update_option( 'woocommerce_flat_rate_' . $flat_iid . '_settings', $s );
		}
		if ( '' !== $free_min ) {
			if ( ! $free_iid ) {
				$free_iid = $zone->add_shipping_method( 'free_shipping' );
			}
			$s = get_option( 'woocommerce_free_shipping_' . $free_iid . '_settings', array() );
			$s = is_array( $s ) ? $s : array();
			$s = array_merge( array( 'title' => __( 'Ücretsiz Kargo', 'velocity-storefront' ) ), $s );
			$s['requires']   = 'min_amount';
			$s['min_amount'] = $free_min;
			update_option( 'woocommerce_free_shipping_' . $free_iid . '_settings', $s );
		}
	}
}
