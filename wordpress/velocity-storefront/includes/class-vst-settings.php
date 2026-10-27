<?php
/**
 * Site-genel ayarlar — SaaS'ten beslenir (source of truth = Velocity SaaS).
 *
 * Kullanıcı config'i SaaS panelinden SİTE-BAĞIMSIZ girer; SaaS her siteye `velocity/v1/settings`
 * ile push eder. Eklenti bunları option'da tutar ve uygular. Per-ürün override (metabox) yine geçerli.
 *
 * Şu anki ayarlar:
 *   - min_order_qty            : mağaza-geneli minimum ürün adedi (per-ürün metabox ezebilir)
 *   - min_order_amount         : minimum sepet ara toplamı (₺); 0 = sınır yok
 *   - force_classic            : blok şablonları klasiğe çevir
 *   - brand_kit                : marka paleti (accent/primary/bg/text)
 *   - columns_desktop/tablet/mobile : katalog ızgara sütun sayısı (1–6)
 *   - merchant_enabled         : Merchant feed açık mı (feed'in kendi option'ı: vst_merchant)
 *   - merchant_google_category : varsayılan Google ürün kategorisi
 *   - merchant_brand_fallback  : markası boş ürünler için yedek marka
 *   - services                 : ürün detayındaki hizmet kartları [{icon,title,text}] (en fazla 6)
 *   - policy_tabs              : prosedür sekmeleri {shipping,returns,bulk} => {title,content}
 *   - payment_badges           : footer ödeme rozetleri [{key,enabled,media_id}] (key sabit beyaz-listeden)
 *
 * YENİ AYAR EKLERKEN ÜÇ YER: all() varsayılanları, rest_set() beyaz-listesi, VST_Admin formu.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Settings
 */
class VST_Settings {

	const OPTION = 'vst_settings';

	/** Hizmet kartı ikonları — sabit liste (ön yüz bu anahtarlara göre SVG basar). */
	const ICONS = array( 'truck', 'box', 'refresh', 'shield', 'card', 'headset' );

	/** Hizmet kartı üst sınırı. */
	const MAX_SERVICES = 6;

	/** Prosedür sekmesi anahtarları. */
	const POLICY_KEYS = array( 'shipping', 'returns', 'bulk' );

	/** Ödeme rozeti anahtarları — sabit beyaz-liste (footer alt barı bunlara göre render eder). */
	const PAYMENT_KEYS = array( 'paytr', 'iyzico', 'mastercard', 'visa', 'amex', 'troy', 'paypal', 'stripe' );

	/** Varsayılan olarak açık gelen ödeme rozetleri (kullanıcı isteği: iyzico dahil). */
	const PAYMENT_DEFAULT_ON = array( 'paytr', 'iyzico', 'mastercard', 'visa', 'troy' );

	/** Katalog sütun sayısı sınırları. */
	const MIN_COLUMNS = 1;
	const MAX_COLUMNS = 6;

	/** Konteyner genişliği sınırları (px) — header/içerik+footer. */
	const MIN_WIDTH = 960;
	const MAX_WIDTH = 2200;

	/** @return array Prosedür sekmelerinin varsayılan başlıkları. */
	public static function default_policy_tabs() {
		return array(
			'shipping' => array(
				'title'   => __( 'Kargo ve Teslimat', 'velocity-storefront' ),
				'content' => '',
			),
			'returns'  => array(
				'title'   => __( 'İade ve Değişim', 'velocity-storefront' ),
				'content' => '',
			),
			'bulk'     => array(
				'title'   => __( 'Toplu Alım', 'velocity-storefront' ),
				'content' => '',
			),
		);
	}

	/** @return array Ödeme rozetlerinin varsayılanı — tam liste (sabit sırayla), 5 tanesi açık. */
	public static function default_payment_badges() {
		$out = array();
		foreach ( self::PAYMENT_KEYS as $key ) {
			$out[] = array(
				'key'      => $key,
				'enabled'  => in_array( $key, self::PAYMENT_DEFAULT_ON, true ),
				'media_id' => 0,
			);
		}
		return $out;
	}

	/** @return array Varsayılanlarla birleşik ayarlar. */
	public function all() {
		$data = get_option( self::OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		return wp_parse_args(
			$data,
			array(
				'min_order_qty'            => 1,
				'min_order_amount'         => 0,
				'force_classic'            => true,
				// Marka kiti: SaaS'ten gelen palet (renkler). Ön yüzde CSS değişkeni olarak yayılır.
				'brand_kit'                => array( 'accent' => '', 'primary' => '', 'bg' => '', 'text' => '' ),
				// Katalog ızgarası — kırılım başına sütun sayısı.
				'columns_desktop'          => 3,
				'columns_tablet'           => 2,
				'columns_mobile'           => 2,
				// Kategori/mağaza sayfasında sayfa başına ürün (1–96). Tema loop_shop_per_page ile okur.
				'shop_per_page'            => 12,
				// Katalog düzen oranı: '3-9' (solda dar filtre) veya '4-8'.
				'catalog_ratio'            => '3-9',
				// Konteyner genişlikleri (px): içerik+footer ve header. Varsayılan ikisi de 1450 (hizalı).
				'content_max_width'        => 1450,
				'header_max_width'         => 1450,
				// Ürün kartı tasarım deseni (grid/carousel/kategori aynı). Varsayılan = mevcut görünüm.
				'card_design'              => array( 'preset' => 'bordered', 'imageFit' => 'contain', 'align' => 'left', 'button' => 'always' ),
				// Ürün kartında adet +/- inputu gösterilsin mi (arşiv/kategori).
				'card_qty'                 => false,
				// Adet-paketi widget'ı görünümü (SaaS Tasarım tabı): göster/gizle + renkler. Boş renk = varsayılan.
				'bundle_style'             => self::default_bundle_style(),
				// Merchant feed (feed'in kendi verisi ayrı option'da: vst_merchant).
				'merchant_enabled'         => false,
				'merchant_google_category' => '',
				'merchant_brand_fallback'  => '',
				// Ürün detayındaki hizmet/avantaj kartları.
				'services'                 => array(),
				// Prosedür sekmeleri (kargo/iade/toplu alım).
				'policy_tabs'              => self::default_policy_tabs(),
				// Footer ödeme rozetleri (görsel destekli).
				'payment_badges'           => self::default_payment_badges(),
			)
		);
	}

	public function get( $key ) {
		$all = $this->all();
		return isset( $all[ $key ] ) ? $all[ $key ] : null;
	}

	/** Mağaza-geneli minimum adet (>=1). */
	public function global_min_qty() {
		return max( 1, intval( $this->get( 'min_order_qty' ) ) );
	}

	/* ---------------------------------------------------------------------
	 * Sanitizasyon yardımcıları — admin formu ve REST push AYNI kodu kullanır.
	 * ------------------------------------------------------------------- */

	/** Google Fonts aile adı: harf/rakam/boşluk/tire, en fazla 60 karakter; geçersizse '' (tema varsayılanı). */
	public static function sanitize_font( $v ) {
		$v = trim( (string) $v );
		return preg_match( '/^[A-Za-z0-9 \-]{2,60}$/', $v ) ? $v : '';
	}

	/** Sütun sayısı: tamsayı + 1–6 aralığına kıstır; sayı değilse varsayılan. */
	public static function sanitize_columns( $value, $default = 4 ) {
		if ( ! is_scalar( $value ) || '' === trim( (string) $value ) || ! is_numeric( $value ) ) {
			return (int) $default;
		}
		return max( self::MIN_COLUMNS, min( self::MAX_COLUMNS, absint( $value ) ) );
	}

	/** Konteyner genişliği (px): tamsayı + 960–2200 aralığına kıstır; sayı değilse varsayılan. */
	public static function sanitize_px( $value, $default = 1450 ) {
		if ( ! is_scalar( $value ) || '' === trim( (string) $value ) || ! is_numeric( $value ) ) {
			return (int) $default;
		}
		return max( self::MIN_WIDTH, min( self::MAX_WIDTH, absint( $value ) ) );
	}

	/** Ürün kartı tasarım deseni: yalnız beyaz-liste enum değerleri; geçersiz alan varsayılana düşer. */
	public static function sanitize_card_design( $raw ) {
		$raw = is_array( $raw ) ? $raw : array();
		$pick = static function ( $val, $allowed, $default ) {
			return in_array( $val, $allowed, true ) ? $val : $default;
		};
		return array(
			'preset'   => $pick( $raw['preset'] ?? '', array( 'bordered', 'shadow', 'minimal', 'boxed' ), 'bordered' ),
			'imageFit' => $pick( $raw['imageFit'] ?? '', array( 'contain', 'cover' ), 'contain' ),
			'align'    => $pick( $raw['align'] ?? '', array( 'left', 'center', 'right' ), 'left' ),
			'button'   => $pick( $raw['button'] ?? '', array( 'always', 'hover' ), 'always' ),
		);
	}

	/** Adet-paketi görünüm varsayılanı — tüm alanlar açık, tüm renkler boş (mevcut görünüm korunur). */
	public static function default_bundle_style() {
		return array(
			'showUnit'   => true,
			'showSave'   => true,
			'showPct'    => true,
			'showCompare' => true,
			'showBadge'  => true,
			'cardBg'     => '',
			'cardBorder' => '',
			'selBg'      => '',
			'selBorder'  => '',
			'heading'    => '',
			'qty'        => '',
			'price'      => '',
			'unit'       => '',
			'save'       => '',
			'compare'    => '',
			'badgeBg'    => '',
			'badgeText'  => '',
			'pctBg'      => '',
			'pctText'    => '',
			'headingAlign' => 'center',
			'marginTop'  => 18,
			'marginRight' => 0,
			'marginBottom' => 18,
			'marginLeft' => 0,
			'padTop'     => 14,
			'padRight'   => 16,
			'padBottom'  => 14,
			'padLeft'    => 16,
		);
	}

	/**
	 * Adet-paketi görünümü: göster/gizle (bool) + renkler (yalnız #hex, geçersiz/boş = varsayılan).
	 * Gönderilmeyen görünürlük anahtarı açık kabul edilir (geriye dönük uyumlu).
	 */
	public static function sanitize_bundle_style( $raw ) {
		$raw = is_array( $raw ) ? $raw : array();
		$out = self::default_bundle_style();
		foreach ( array( 'showUnit', 'showSave', 'showPct', 'showCompare', 'showBadge' ) as $k ) {
			if ( array_key_exists( $k, $raw ) ) {
				$out[ $k ] = (bool) $raw[ $k ];
			}
		}
		foreach ( array( 'cardBg', 'cardBorder', 'selBg', 'selBorder', 'heading', 'qty', 'price', 'unit', 'save', 'compare', 'badgeBg', 'badgeText', 'pctBg', 'pctText' ) as $k ) {
			$v = ( isset( $raw[ $k ] ) && is_scalar( $raw[ $k ] ) ) ? trim( (string) $raw[ $k ] ) : '';
			$out[ $k ] = preg_match( '/^#[0-9a-fA-F]{3,8}$/', $v ) ? $v : '';
		}
		// Başlık hizası (enum) + boşluklar (0–200 px tamsayı).
		if ( isset( $raw['headingAlign'] ) && in_array( $raw['headingAlign'], array( 'left', 'center', 'right' ), true ) ) {
			$out['headingAlign'] = $raw['headingAlign'];
		}
		foreach ( array( 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'padTop', 'padRight', 'padBottom', 'padLeft' ) as $k ) {
			if ( isset( $raw[ $k ] ) && is_numeric( $raw[ $k ] ) ) {
				$out[ $k ] = max( 0, min( 200, (int) $raw[ $k ] ) );
			}
		}
		return $out;
	}

	/** Yetkili Satıcı kartı görünümü (site-bazlı): göster/otomatik/belge + başlık/etiket. */
	public static function sanitize_authorized_seller_style( $raw ) {
		$raw = is_array( $raw ) ? $raw : array();
		return array(
			'enabled'   => ! isset( $raw['enabled'] ) || ! empty( $raw['enabled'] ),
			'auto'      => ! isset( $raw['auto'] ) || ! empty( $raw['auto'] ),
			'show_doc'  => ! isset( $raw['show_doc'] ) || ! empty( $raw['show_doc'] ),
			'heading'   => isset( $raw['heading'] ) ? sanitize_text_field( (string) $raw['heading'] ) : '',
			'doc_label' => isset( $raw['doc_label'] ) ? sanitize_text_field( (string) $raw['doc_label'] ) : '',
		);
	}

	/**
	 * Yetkili-marka listesi [{brand,doc_url,doc_title,text,enabled}] — pivoxml'den push edilir.
	 * Boş markalı satırlar atlanır; en fazla 500 kayıt. Marka eşleştirmesi ön yüzde küçük-harf normalize ile.
	 */
	public static function sanitize_authorized_sellers( $raw ) {
		$out = array();
		if ( ! is_array( $raw ) ) {
			return $out;
		}
		foreach ( $raw as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$brand = isset( $row['brand'] ) ? sanitize_text_field( (string) $row['brand'] ) : '';
			if ( '' === trim( $brand ) ) {
				continue;
			}
			$out[] = array(
				'brand'     => $brand,
				'doc_url'   => isset( $row['doc_url'] ) ? esc_url_raw( (string) $row['doc_url'] ) : '',
				'doc_title' => isset( $row['doc_title'] ) ? sanitize_text_field( (string) $row['doc_title'] ) : '',
				'text'      => isset( $row['text'] ) ? sanitize_textarea_field( (string) $row['text'] ) : '',
				'enabled'   => ! isset( $row['enabled'] ) || ! empty( $row['enabled'] ),
			);
			if ( count( $out ) >= 500 ) {
				break;
			}
		}
		return $out;
	}

	/** WhatsApp Destek: enabled/float/card bool, numara (rakam+ +/boşluk), mesaj/etiket/kart metinleri düz metin. */
	public static function sanitize_whatsapp( $raw ) {
		$raw = is_array( $raw ) ? $raw : array();
		return array(
			'enabled'     => ! empty( $raw['enabled'] ),
			'number'      => isset( $raw['number'] ) ? preg_replace( '/[^0-9+ ]/', '', (string) $raw['number'] ) : '',
			'message'     => isset( $raw['message'] ) ? sanitize_text_field( (string) $raw['message'] ) : '',
			'float'       => ! empty( $raw['float'] ),
			'label'       => isset( $raw['label'] ) ? sanitize_text_field( (string) $raw['label'] ) : '',
			'card'        => ! empty( $raw['card'] ),
			'cardHeading' => isset( $raw['cardHeading'] ) ? sanitize_text_field( (string) $raw['cardHeading'] ) : '',
			'cardText'    => isset( $raw['cardText'] ) ? sanitize_textarea_field( (string) $raw['cardText'] ) : '',
		);
	}

	/**
	 * Hizmet kartları: [{icon,title,text}] — ikon beyaz-listeden, başlık/metin düz metin,
	 * tamamen boş satırlar atlanır, en fazla MAX_SERVICES kayıt.
	 */
	public static function sanitize_services( $raw ) {
		$out = array();
		if ( ! is_array( $raw ) ) {
			return $out;
		}
		foreach ( $raw as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$title = isset( $row['title'] ) && is_scalar( $row['title'] ) ? sanitize_text_field( (string) $row['title'] ) : '';
			$text  = isset( $row['text'] ) && is_scalar( $row['text'] ) ? sanitize_text_field( (string) $row['text'] ) : '';
			if ( '' === $title && '' === $text ) {
				continue; // boş satır → yok say
			}
			$icon = isset( $row['icon'] ) && is_scalar( $row['icon'] ) ? sanitize_key( (string) $row['icon'] ) : '';
			if ( ! in_array( $icon, self::ICONS, true ) ) {
				$icon = self::ICONS[0];
			}
			$out[] = array(
				'icon'  => $icon,
				'title' => $title,
				'text'  => $text,
			);
			if ( count( $out ) >= self::MAX_SERVICES ) {
				break;
			}
		}
		return $out;
	}

	/**
	 * Prosedür sekmeleri: sabit üç anahtar; başlık düz metin, içerik wp_kses_post.
	 * Gönderilmeyen alanlar $current değerini korur (kısmi güncelleme).
	 */
	public static function sanitize_policy_tabs( $raw, $current = array() ) {
		$defaults = self::default_policy_tabs();
		$current  = is_array( $current ) ? $current : array();
		$raw      = is_array( $raw ) ? $raw : array();
		$out      = array();
		foreach ( self::POLICY_KEYS as $key ) {
			$cur = isset( $current[ $key ] ) && is_array( $current[ $key ] ) ? $current[ $key ] : array();
			$in  = isset( $raw[ $key ] ) && is_array( $raw[ $key ] ) ? $raw[ $key ] : array();

			if ( isset( $in['title'] ) && is_scalar( $in['title'] ) ) {
				$title = sanitize_text_field( (string) $in['title'] );
			} else {
				$title = isset( $cur['title'] ) ? sanitize_text_field( (string) $cur['title'] ) : '';
			}
			if ( '' === $title ) {
				$title = $defaults[ $key ]['title'];
			}

			if ( isset( $in['content'] ) && is_scalar( $in['content'] ) ) {
				$content = wp_kses_post( (string) $in['content'] );
			} else {
				$content = isset( $cur['content'] ) ? wp_kses_post( (string) $cur['content'] ) : '';
			}

			$out[ $key ] = array(
				'title'   => $title,
				'content' => $content,
			);
		}
		return $out;
	}

	/**
	 * Ödeme rozetleri: [{key,enabled,media_id}] — key sabit beyaz-listeden (dışı atlanır),
	 * enabled bool, media_id absint (0 = görsel yok → metin/CSS rozete düşer). Çıktı sabit
	 * sıralı ve tam listedir; gönderilmeyen anahtar kapalı sayılır. Anahtar hem satırın
	 * 'key' alanından hem de dizi anahtarından okunabilir (admin formu ikincisini kullanır).
	 * Ham/boş girdide varsayılana döner (kaza sonucu tüm rozetlerin silinmesini önler).
	 */
	public static function sanitize_payment_badges( $raw ) {
		if ( ! is_array( $raw ) || empty( $raw ) ) {
			return self::default_payment_badges();
		}
		$submitted = array();
		foreach ( $raw as $row_key => $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$key = isset( $row['key'] ) && is_scalar( $row['key'] )
				? sanitize_key( (string) $row['key'] )
				: sanitize_key( (string) $row_key );
			if ( '' === $key || ! in_array( $key, self::PAYMENT_KEYS, true ) ) {
				continue; // beyaz-liste dışı → atla
			}
			$submitted[ $key ] = array(
				'key'      => $key,
				'enabled'  => ! empty( $row['enabled'] ),
				'media_id' => isset( $row['media_id'] ) ? absint( $row['media_id'] ) : 0,
			);
		}
		$out = array();
		foreach ( self::PAYMENT_KEYS as $key ) {
			$out[] = isset( $submitted[ $key ] )
				? $submitted[ $key ]
				: array( 'key' => $key, 'enabled' => false, 'media_id' => 0 );
		}
		return $out;
	}

	/* ---------------------------------------------------------------------
	 * Okuma kolaylıkları (ön yüz bunları kullanır).
	 * ------------------------------------------------------------------- */

	/** @return string '3-9' veya '4-8'. */
	public function catalog_ratio() {
		$v = $this->get( 'catalog_ratio' );
		return in_array( $v, array( '3-9', '4-8' ), true ) ? $v : '3-9';
	}

	/** @return bool Kartta adet +/- inputu göster. */
	public function card_qty() {
		return (bool) $this->get( 'card_qty' );
	}

	/** @return array{desktop:int,tablet:int,mobile:int} Katalog sütun sayıları. */
	public function columns() {
		$all = $this->all();
		return array(
			'desktop' => self::sanitize_columns( isset( $all['columns_desktop'] ) ? $all['columns_desktop'] : 4, 4 ),
			'tablet'  => self::sanitize_columns( isset( $all['columns_tablet'] ) ? $all['columns_tablet'] : 3, 3 ),
			'mobile'  => self::sanitize_columns( isset( $all['columns_mobile'] ) ? $all['columns_mobile'] : 2, 2 ),
		);
	}

	/** @return array Normalize edilmiş hizmet kartları. */
	public function services() {
		return self::sanitize_services( $this->get( 'services' ) );
	}

	/** @return array Normalize edilmiş prosedür sekmeleri (üç anahtar da garanti). */
	public function policy_tabs() {
		return self::sanitize_policy_tabs( $this->get( 'policy_tabs' ), self::default_policy_tabs() );
	}

	/** @return array Normalize edilmiş ödeme rozetleri ([{key,enabled,media_id}], tam liste). */
	public function payment_badges() {
		return self::sanitize_payment_badges( $this->get( 'payment_badges' ) );
	}

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		if ( VST_Modules::on( 'min_order' ) ) {
			add_action( 'woocommerce_check_cart_items', array( $this, 'enforce_min_order_amount' ) );
		}
		if ( VST_Modules::on( 'brand_css' ) ) {
			add_action( 'wp_head', array( $this, 'output_brand_css' ), 99 );
		}
	}

	/** Marka kiti paletini ön yüzde CSS değişkeni olarak yay (bundle widget'ı vb. --vst-accent kullanır). */
	public function output_brand_css() {
		$kit = $this->get( 'brand_kit' );
		if ( ! is_array( $kit ) ) {
			return;
		}
		$vars = array();
		$map  = array( 'accent' => '--vst-accent', 'primary' => '--vst-primary', 'bg' => '--vst-bg', 'text' => '--vst-text' );
		foreach ( $map as $key => $cssVar ) {
			$val = isset( $kit[ $key ] ) ? trim( (string) $kit[ $key ] ) : '';
			// Yalnız GEÇERLİ hex uzunlukları: #RGB, #RGBA, #RRGGBB, #RRGGBBAA. Önceki {3,8} aralığı
			// #12345 (5) / #1234567 (7) gibi geçersiz değerleri de kabul edip bozuk CSS değişkeni basıyordu.
			if ( '' !== $val && preg_match( '/^#?(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/', $val ) ) {
				$vars[] = $cssVar . ':' . ( '#' === $val[0] ? $val : '#' . $val );
			}
		}
		if ( $vars ) {
			echo "\n<style id=\"vst-brand\">:root{" . esc_html( implode( ';', $vars ) ) . "}</style>\n";
		}

		// Site-bazı Özel CSS (store-builder Ayarlar > Özel CSS) — en sonda basılır ki her şeyi ezebilsin.
		$opt = get_option( 'vst_settings', array() );
		$css = ( is_array( $opt ) && isset( $opt['custom_css'] ) ) ? (string) $opt['custom_css'] : '';
		if ( '' !== trim( $css ) ) {
			// </style> kaçışına karşı çift güvenlik (kaydederken de wp_strip_all_tags yapıldı). CSS ham basılır.
			$safe = preg_replace( '#</\s*style#i', '', $css );
			echo "\n<style id=\"vst-custom-css\">\n" . $safe . "\n</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- CSS içerik; </style> kaçışı temizlendi
		}
	}

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'rest_get' ),
					'permission_callback' => array( $this, 'perm' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'rest_set' ),
					'permission_callback' => array( $this, 'perm' ),
				),
			)
		);
	}

	public function perm() {
		return current_user_can( 'manage_options' );
	}

	public function rest_get() {
		return rest_ensure_response( $this->all() );
	}

	/** SaaS push: yalnız gönderilen anahtarları günceller (kısmi güncelleme). */
	public function rest_set( WP_REST_Request $request ) {
		$cur = $this->all();
		if ( null !== $request->get_param( 'min_order_qty' ) ) {
			$cur['min_order_qty'] = max( 1, intval( $request->get_param( 'min_order_qty' ) ) );
		}
		if ( null !== $request->get_param( 'min_order_amount' ) ) {
			$cur['min_order_amount'] = max( 0, floatval( $request->get_param( 'min_order_amount' ) ) );
		}
		// İletişim formunun alıcısı (VST_Contact). Geçersiz/boş → WooCommerce/yönetici e-postasına düşülür.
		if ( null !== $request->get_param( 'contact_email' ) ) {
			$ce                     = sanitize_email( (string) $request->get_param( 'contact_email' ) );
			$cur['contact_email'] = is_email( $ce ) ? $ce : '';
		}
		if ( null !== $request->get_param( 'force_classic' ) ) {
			$cur['force_classic'] = (bool) $request->get_param( 'force_classic' );
		}
		$kit = $request->get_param( 'brand_kit' );
		if ( is_array( $kit ) ) {
			$clean = array();
			foreach ( array( 'accent', 'primary', 'bg', 'text' ) as $k ) {
				$clean[ $k ] = isset( $kit[ $k ] ) ? sanitize_text_field( (string) $kit[ $k ] ) : '';
			}
			// Fontlar (Google Fonts aile adı): tema tüm sayfalarda bunları kullanır. Gönderilmediyse MEVCUT korunur
			// (yalnız renk gönderen Tasarım sekmesi mağaza kurucunun seçtiği fontu silmesin).
			$prev = ( isset( $cur['brand_kit'] ) && is_array( $cur['brand_kit'] ) ) ? $cur['brand_kit'] : array();
			foreach ( array( 'heading_font', 'body_font' ) as $k ) {
				if ( array_key_exists( $k, $kit ) ) {
					$clean[ $k ] = self::sanitize_font( $kit[ $k ] );
				} elseif ( ! empty( $prev[ $k ] ) ) {
					$clean[ $k ] = (string) $prev[ $k ];
				}
			}
			$cur['brand_kit'] = $clean;
		}

		// --- Katalog sütun sayıları (1–6) ---
		$col_defaults = array(
			'columns_desktop' => 4,
			'columns_tablet'  => 3,
			'columns_mobile'  => 2,
		);
		foreach ( $col_defaults as $key => $fallback ) {
			if ( null !== $request->get_param( $key ) ) {
				$cur[ $key ] = self::sanitize_columns( $request->get_param( $key ), $fallback );
			}
		}
		if ( null !== $request->get_param( 'catalog_ratio' ) ) {
			$cur['catalog_ratio'] = in_array( (string) $request->get_param( 'catalog_ratio' ), array( '3-9', '4-8' ), true ) ? (string) $request->get_param( 'catalog_ratio' ) : '3-9';
		}
		// --- Konteyner genişlikleri (px, 960–2200) ---
		foreach ( array( 'content_max_width', 'header_max_width' ) as $key ) {
			if ( null !== $request->get_param( $key ) ) {
				$cur[ $key ] = self::sanitize_px( $request->get_param( $key ), 1450 );
			}
		}
		// --- Ürün kartı tasarım deseni (enum beyaz-liste) ---
		if ( null !== $request->get_param( 'card_design' ) ) {
			$cur['card_design'] = self::sanitize_card_design( $request->get_param( 'card_design' ) );
		}
		if ( null !== $request->get_param( 'card_qty' ) ) {
			$cur['card_qty'] = (bool) $request->get_param( 'card_qty' );
		}
		// --- Adet-paketi widget görünümü (SaaS Tasarım tabı): göster/gizle + renkler ---
		if ( null !== $request->get_param( 'bundle_style' ) ) {
			$cur['bundle_style'] = self::sanitize_bundle_style( $request->get_param( 'bundle_style' ) );
		}

		// Kargo firmaları (pivoxml Araçlar>Kargolar'dan): {name, template} → selectbox + takip-URL şablonu.
		// Geriye dönük: düz string listesi de kabul (şablonsuz). Şablon {tracking} yer tutuculu URL.
		$carriers = $request->get_param( 'carriers' );
		if ( is_array( $carriers ) ) {
			$clean = array();
			$seen  = array();
			foreach ( $carriers as $c ) {
				if ( is_array( $c ) ) {
					$name = isset( $c['name'] ) ? sanitize_text_field( (string) $c['name'] ) : '';
					$tpl  = isset( $c['template'] ) ? sanitize_text_field( (string) $c['template'] ) : '';
				} elseif ( is_scalar( $c ) ) {
					$name = sanitize_text_field( (string) $c );
					$tpl  = '';
				} else {
					continue;
				}
				if ( '' === $name || isset( $seen[ $name ] ) ) {
					continue;
				}
				$seen[ $name ] = true;
				$clean[]       = array( 'name' => $name, 'template' => $tpl );
			}
			$cur['carriers'] = $clean;
		}

		// --- "Ürünü Yapay Zekâya Sor" (shortcode [velocity_ask_ai] + ürün sayfası) — iletilecek metin panelden ---
		$ai = $request->get_param( 'ask_ai' );
		if ( is_array( $ai ) ) {
			$cur['ask_ai'] = array(
				'enabled' => ! isset( $ai['enabled'] ) || ! empty( $ai['enabled'] ),
				'auto'    => ! isset( $ai['auto'] ) || ! empty( $ai['auto'] ),
				'heading' => isset( $ai['heading'] ) ? sanitize_text_field( (string) $ai['heading'] ) : '',
				'prompt'  => isset( $ai['prompt'] ) ? sanitize_textarea_field( (string) $ai['prompt'] ) : '',
				'tools'   => ( isset( $ai['tools'] ) && is_array( $ai['tools'] ) )
					? array_values( array_intersect( array( 'chatgpt', 'claude', 'perplexity', 'gemini' ), array_map( 'sanitize_key', $ai['tools'] ) ) )
					: array( 'chatgpt', 'claude', 'perplexity', 'gemini' ),
			);
		}

		// --- Yetkili Satıcı: kart görünümü (site-bazlı) + marka→belge listesi (pivoxml merkezî) ---
		if ( null !== $request->get_param( 'authorized_seller' ) ) {
			$cur['authorized_seller'] = self::sanitize_authorized_seller_style( $request->get_param( 'authorized_seller' ) );
		}
		$as_list = $request->get_param( 'authorized_sellers' );
		if ( is_array( $as_list ) ) {
			$cur['authorized_sellers'] = self::sanitize_authorized_sellers( $as_list );
		}

		// --- WhatsApp Destek (yüzen buton + [velocity_whatsapp]) ---
		$wa = $request->get_param( 'whatsapp' );
		if ( is_array( $wa ) ) {
			$cur['whatsapp'] = self::sanitize_whatsapp( $wa );
		}

		// --- Merchant feed alanları (feed verisi ayrı option'da: vst_merchant) ---
		if ( null !== $request->get_param( 'merchant_enabled' ) ) {
			$cur['merchant_enabled'] = (bool) $request->get_param( 'merchant_enabled' );
		}
		foreach ( array( 'merchant_google_category', 'merchant_brand_fallback' ) as $key ) {
			$val = $request->get_param( $key );
			if ( null !== $val && is_scalar( $val ) ) {
				$cur[ $key ] = sanitize_text_field( (string) $val );
			}
		}

		// --- Hizmet kartları ---
		if ( null !== $request->get_param( 'services' ) ) {
			$cur['services'] = self::sanitize_services( $request->get_param( 'services' ) );
		}

		// --- Prosedür sekmeleri (kısmi: gönderilmeyen alan korunur) ---
		$tabs = $request->get_param( 'policy_tabs' );
		if ( is_array( $tabs ) ) {
			$cur['policy_tabs'] = self::sanitize_policy_tabs( $tabs, isset( $cur['policy_tabs'] ) ? $cur['policy_tabs'] : array() );
		}

		// --- Ödeme rozetleri (tam liste; beyaz-liste dışı atılır) ---
		$badges = $request->get_param( 'payment_badges' );
		if ( is_array( $badges ) ) {
			$cur['payment_badges'] = self::sanitize_payment_badges( $badges );
		}

		// --- Vitrin görünüm ayarları (sepet/checkout SKU/açıklama/görsel/adet + sepet altı promo) ---
		foreach ( array( 'cart_promo_enabled', 'cart_show_sku', 'cart_show_desc', 'checkout_show_qty', 'checkout_show_sku', 'checkout_show_image' ) as $bkey ) {
			if ( null !== $request->get_param( $bkey ) ) {
				$cur[ $bkey ] = (bool) $request->get_param( $bkey );
			}
		}
		if ( null !== $request->get_param( 'cart_promo_heading' ) && is_scalar( $request->get_param( 'cart_promo_heading' ) ) ) {
			$cur['cart_promo_heading'] = sanitize_text_field( (string) $request->get_param( 'cart_promo_heading' ) );
		}

		// Modüller ayrı option'da (vst_modules); kısmi güncelleme: { modules: { checkout: false, … } }.
		$modules = $request->get_param( 'modules' );
		if ( is_array( $modules ) ) {
			VST_Modules::set( $modules );
		}

		update_option( self::OPTION, $cur, false );
		VST_Cache::purge_all(); // ayar değişimi tüm sayfaları etkileyebilir
		return rest_ensure_response(
			array(
				'ok'       => true,
				'settings' => $cur,
			)
		);
	}

	/** Minimum sepet tutarı zorlaması (sepet + checkout). */
	public function enforce_min_order_amount() {
		$min = floatval( $this->get( 'min_order_amount' ) );
		if ( $min <= 0 || ! WC()->cart ) {
			return;
		}
		$subtotal = (float) WC()->cart->get_subtotal();
		if ( $subtotal < $min ) {
			wc_add_notice(
				sprintf(
					/* translators: 1: minimum tutar, 2: mevcut ara toplam */
					__( 'Minimum sipariş tutarı %1$s. Sepet ara toplamınız: %2$s.', 'velocity-storefront' ),
					wp_strip_all_tags( wc_price( $min ) ),
					wp_strip_all_tags( wc_price( $subtotal ) )
				),
				'error'
			);
		}
	}
}
