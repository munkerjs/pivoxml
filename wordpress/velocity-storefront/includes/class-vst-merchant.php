<?php
/**
 * Google Merchant Center ürün feed'i (RSS 2.0 + `g:` namespace).
 *
 * Feed adresi TAHMİN EDİLEMEZ: `velocity/v1/merchant/<token>.xml`. Token `vst_merchant`
 * option'unda tutulur; yoksa ilk erişimde üretilir. Oturum gerektirmez (Google botu
 * kimliksiz çeker) — güvenlik token'ın gizliliğine dayanır, bu yüzden `hash_equals`
 * ile sabit-zamanlı karşılaştırma yapılır ve yanlış token 404 döner (uç varlığını sızdırmaz).
 *
 * Uçlar:
 *   GET  velocity/v1/merchant/<token>.xml  → PUBLIC, XML feed
 *   GET  velocity/v1/merchant              → ayarlar + feed_url (yetkili; SaaS okur)
 *   POST velocity/v1/merchant              → ayar güncelle / token döndür (yetkili)
 *
 * Bellek: ürünler `wc_get_products` ile 200'lük turlar hâlinde dolaşılır ve her `<item>`
 * anında `echo` edilir; tüm feed asla bellekte birikmez.
 *
 * ÖNEMLİ: `product_payload()` hem bu feed'in hem de VST_Schema'nın (JSON-LD) TEK veri
 * kaynağıdır. Google'ın 1 numaralı askıya alma sebebi feed ile sayfa arasındaki
 * fiyat/stok uyuşmazlığıdır; iki çıktı da aynı diziden beslenerek bu engellenir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Merchant
 */
class VST_Merchant {

	const OPTION = 'vst_merchant';

	/** Tek turda çekilecek ürün sayısı (bellek/sorgu dengesi). */
	const BATCH = 200;

	/** g:additional_image_link üst sınırı (Google: en fazla 10). */
	const MAX_EXTRA_IMAGES = 10;

	/** Google metin sınırları. */
	const MAX_TITLE = 150;
	const MAX_DESCRIPTION = 5000;

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		// Zamanlı önbellek: WP-Cron ile belirli saatte feed'i üret + dosyaya yaz.
		add_action( 'vst_merchant_rebuild', array( $this, 'rebuild_feeds' ) );
		add_action( 'init', array( $this, 'maybe_schedule_cron' ) );
	}

	/* ---------------------------------------------------------------------
	 * Zamanlı önbellek (WP-Cron) — büyük katalogda canlı üretim ağır; belirli saatte üret + servis et.
	 * ------------------------------------------------------------------- */

	/** Önbellek dizini (uploads/velocity-feed). Yoksa oluşturur. @return string yol veya '' */
	private function cache_dir() {
		$up = wp_upload_dir();
		if ( ! empty( $up['error'] ) ) {
			return '';
		}
		$dir = trailingslashit( $up['basedir'] ) . 'velocity-feed';
		if ( ! is_dir( $dir ) ) {
			wp_mkdir_p( $dir );
			@file_put_contents( $dir . '/index.html', '' ); // phpcs:ignore -- dizin listelemesini engelle
		}
		return is_dir( $dir ) ? $dir : '';
	}

	/** Önbelleklenmiş feed dosyasının yolu (varsa + boş değilse). Token adı içinde → doğrudan tahmin zor. */
	private function cached_file( $which ) {
		$dir = $this->cache_dir();
		if ( ! $dir ) {
			return '';
		}
		$path = $dir . '/' . $which . '-' . $this->token() . '.xml';
		return ( is_file( $path ) && filesize( $path ) > 0 ) ? $path : '';
	}

	/** Cron: her iki feed'i üret + dosyaya yaz + son-üretim zamanını kaydet. */
	public function rebuild_feeds() {
		if ( empty( $this->config()['enabled'] ) || ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 900 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		$dir = $this->cache_dir();
		if ( ! $dir ) {
			return;
		}
		$token = $this->token();
		ob_start(); $this->stream_feed( false ); $g = ob_get_clean();
		ob_start(); $this->stream_akakce_feed( false ); $a = ob_get_clean();
		if ( is_string( $g ) && '' !== $g ) {
			@file_put_contents( $dir . '/google-' . $token . '.xml', $g ); // phpcs:ignore
		}
		if ( is_string( $a ) && '' !== $a ) {
			@file_put_contents( $dir . '/akakce-' . $token . '.xml', $a ); // phpcs:ignore
		}
		update_option( 'vst_merchant_built', time(), false );
	}

	/** Ayara göre günlük cron'u kur/kaldır (init'te). */
	public function maybe_schedule_cron() {
		$cfg       = $this->config();
		$scheduled = wp_next_scheduled( 'vst_merchant_rebuild' );
		if ( 'scheduled' === $cfg['cache_mode'] ) {
			if ( ! $scheduled ) {
				wp_schedule_event( self::next_hour_ts( (int) $cfg['cron_hour'] ), 'daily', 'vst_merchant_rebuild' );
			}
		} elseif ( $scheduled ) {
			wp_unschedule_event( $scheduled, 'vst_merchant_rebuild' );
		}
	}

	/** Site saat dilimine göre HH:00'ın bir sonraki oluşumu (timestamp). */
	public static function next_hour_ts( $hour ) {
		$hour   = max( 0, min( 23, (int) $hour ) );
		$tz     = function_exists( 'wp_timezone' ) ? wp_timezone() : new DateTimeZone( 'UTC' );
		$now    = new DateTime( 'now', $tz );
		$target = new DateTime( 'now', $tz );
		$target->setTime( $hour, 0, 0 );
		if ( $target <= $now ) {
			$target->modify( '+1 day' );
		}
		return $target->getTimestamp();
	}

	/* ---------------------------------------------------------------------
	 * Ayarlar
	 * ------------------------------------------------------------------- */

	/** @return array Varsayılanlarla birleşik `vst_merchant` ayarları. */
	public function config() {
		$data = get_option( self::OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		$cfg = wp_parse_args(
			$data,
			array(
				'token'            => '',
				'enabled'          => true,
				// g:brand zorunlu; markasız üründe bu değer (boşsa site adı) kullanılır.
				'brand_fallback'   => '',
				// g:google_product_category — Google taksonomi kimliği veya tam yol metni.
				'google_category'  => '',
				// Önbellek modu: 'live' = her istekte canlı üret; 'scheduled' = günde bir üret + dosyadan servis et.
				'cache_mode'       => 'live',
				// Zamanlı modda üretim saati (site saat dilimine göre 0-23).
				'cron_hour'        => 3,
			)
		);
		// enabled/brand_fallback/google_category satıcı tarafından Velocity panelinde (vst_settings
		// > Merchant sekmesi) düzenlenir → token dışındaki alanlar için ORASI kaynaktır. Token gizli
		// kalması için yalnız bu option'da tutulur.
		$set = get_option( 'vst_settings', array() );
		if ( is_array( $set ) ) {
			if ( isset( $set['merchant_enabled'] ) ) {
				$cfg['enabled'] = (bool) $set['merchant_enabled'];
			}
			if ( ! empty( $set['merchant_brand_fallback'] ) ) {
				$cfg['brand_fallback'] = (string) $set['merchant_brand_fallback'];
			}
			if ( ! empty( $set['merchant_google_category'] ) ) {
				$cfg['google_category'] = (string) $set['merchant_google_category'];
			}
			if ( isset( $set['merchant_cache_mode'] ) ) {
				$cfg['cache_mode'] = 'scheduled' === $set['merchant_cache_mode'] ? 'scheduled' : 'live';
			}
			if ( isset( $set['merchant_cron_hour'] ) ) {
				$cfg['cron_hour'] = max( 0, min( 23, (int) $set['merchant_cron_hour'] ) );
			}
		}
		return $cfg;
	}

	/** Token'ı döndürür; yoksa üretip kaydeder. */
	public function token() {
		$cfg = $this->config();
		if ( '' === (string) $cfg['token'] ) {
			// Yalnız harf+rakam: rota regex'i ([A-Za-z0-9]+) ve URL güvenliği için.
			$cfg['token'] = wp_generate_password( 32, false, false );
			update_option( self::OPTION, $cfg, false );
		}
		return (string) $cfg['token'];
	}

	/** @return string Tam feed adresi. */
	public function feed_url() {
		return rest_url( VST_REST_NS . '/merchant/' . $this->token() . '.xml' );
	}

	/** Akakçe feed adresi (aynı token). */
	public function akakce_feed_url() {
		return rest_url( VST_REST_NS . '/merchant/' . $this->token() . '/akakce.xml' );
	}

	/** Markasız ürünler için yedek marka adı. */
	private function brand_fallback() {
		$cfg = $this->config();
		// Mağaza adı OTOMATİK yedek marka DEĞİL: üçüncü taraf ürüne kendi adını marka yazmak Merchant'ta yanlış beyan.
		// Yalnız satıcı panelde bilerek yazdıysa (kendi markalı ürünler) kullanılır; yoksa marka boş + identifier_exists=no.
		return trim( (string) $cfg['brand_fallback'] );
	}

	/* ---------------------------------------------------------------------
	 * REST kayıtları
	 * ------------------------------------------------------------------- */

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/merchant/(?P<token>[A-Za-z0-9]+)\.xml',
			array(
				'methods'  => WP_REST_Server::READABLE,
				'callback' => array( $this, 'serve_feed' ),
				// PUBLIC: Google Merchant Center feed'i oturumsuz çeker. Gizlilik token'da.
				'permission_callback' => '__return_true',
			)
		);

		// PUBLIC: Akakçe fiyat karşılaştırma feed'i (aynı token, farklı şema).
		register_rest_route(
			VST_REST_NS,
			'/merchant/(?P<token>[A-Za-z0-9]+)/akakce\.xml',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'serve_akakce_feed' ),
				'permission_callback' => '__return_true',
			)
		);

		register_rest_route(
			VST_REST_NS,
			'/merchant',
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

	/** SaaS feed adresini ve ayarları buradan okur. */
	public function rest_get() {
		$cfg = $this->config();
		unset( $cfg['token'] ); // token yalnız feed_url içinde döner
		$cfg['feed_url'] = $this->feed_url();
		return rest_ensure_response( $cfg );
	}

	/** Kısmi güncelleme (yalnız gönderilen anahtarlar). `rotate_token=1` yeni token üretir. */
	public function rest_set( WP_REST_Request $request ) {
		$cur = $this->config();

		if ( null !== $request->get_param( 'enabled' ) ) {
			$cur['enabled'] = (bool) $request->get_param( 'enabled' );
		}
		if ( null !== $request->get_param( 'brand_fallback' ) ) {
			$cur['brand_fallback'] = sanitize_text_field( (string) $request->get_param( 'brand_fallback' ) );
		}
		if ( null !== $request->get_param( 'google_category' ) ) {
			$cur['google_category'] = sanitize_text_field( (string) $request->get_param( 'google_category' ) );
		}
		if ( $request->get_param( 'rotate_token' ) ) {
			$cur['token'] = wp_generate_password( 32, false, false );
		}

		update_option( self::OPTION, $cur, false );

		$out = $cur;
		unset( $out['token'] );
		$out['feed_url'] = $this->feed_url();

		return rest_ensure_response(
			array(
				'ok'       => true,
				'merchant' => $out,
			)
		);
	}

	/* ---------------------------------------------------------------------
	 * Feed sunumu
	 * ------------------------------------------------------------------- */

	/**
	 * PUBLIC uç. Token doğruysa XML akıtır ve süreci sonlandırır (REST katmanı JSON'a
	 * çevirmesin diye `exit`). Token yanlışsa 404 — feed'in varlığını sızdırmamak için.
	 */
	public function serve_feed( WP_REST_Request $request ) {
		$cfg   = $this->config();
		$token = (string) $request['token'];

		if ( empty( $cfg['enabled'] ) || '' === (string) $cfg['token'] || ! hash_equals( (string) $cfg['token'], $token ) ) {
			return new WP_Error( 'vst_merchant_404', __( 'Feed bulunamadı.', 'velocity-storefront' ), array( 'status' => 404 ) );
		}
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_products' ) ) {
			return new WP_Error( 'vst_no_wc', __( 'WooCommerce etkin değil.', 'velocity-storefront' ), array( 'status' => 409 ) );
		}

		// Zamanlı mod + hazır dosya varsa canlı üretim yerine önbellekten servis et (büyük katalogda hızlı).
		$cached = ( 'scheduled' === $cfg['cache_mode'] ) ? $this->cached_file( 'google' ) : '';
		if ( '' !== $cached ) {
			$this->serve_cached( $cached );
		}

		$this->stream_feed();
		exit;
	}

	/** Önbelleklenmiş XML dosyasını başlıklarla akıtır ve süreci sonlandırır. */
	private function serve_cached( $path ) {
		header_remove( 'X-Robots-Tag' );
		nocache_headers();
		header( 'Content-Type: application/xml; charset=utf-8' );
		readfile( $path ); // phpcs:ignore WordPress.WP.AlternativeFunctions -- statik dosya servisi
		exit;
	}

	/** RSS 2.0 gövdesini doğrudan çıktıya akıtır. */
	private function stream_feed() {
		if ( function_exists( 'wc_set_time_limit' ) ) {
			wc_set_time_limit( 0 );
		}

		// REST sunucusu Content-Type: application/json ve X-Robots-Tag: noindex göndermişti;
		// ikisini de ezelim (başlıklar henüz gönderilmedi, çıktı bu satırdan sonra başlıyor).
		header_remove( 'X-Robots-Tag' );
		nocache_headers(); // fiyat/stok tazeliği feed'in tüm amacı — ara katman cache'lemesin
		header( 'Content-Type: application/xml; charset=utf-8' );

		$title = self::xml( get_bloginfo( 'name' ) );
		$link  = self::xml( home_url( '/' ) );
		$desc  = self::xml( get_bloginfo( 'description' ) );
		if ( '' === $desc ) {
			$desc = $title; // <description> ZORUNLU, boş bırakılamaz
		}

		echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
		echo '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">' . "\n";
		echo "<channel>\n";
		echo "\t<title>" . $title . "</title>\n";
		echo "\t<link>" . $link . "</link>\n";
		echo "\t<description>" . $desc . "</description>\n";

		$page = 1;
		do {
			$products = wc_get_products(
				array(
					'status'  => 'publish',
					'limit'   => self::BATCH,
					'page'    => $page,
					'orderby' => 'ID',
					'order'   => 'ASC',
					'return'  => 'objects',
				)
			);

			foreach ( $products as $product ) {
				if ( ! $product instanceof WC_Product ) {
					continue;
				}
				// Varyasyonlu üründe her varyasyon AYRI item olmalı (aynı item_group_id ile).
				if ( $product->is_type( 'variable' ) ) {
					foreach ( $product->get_children() as $child_id ) {
						$variation = wc_get_product( $child_id );
						if ( $variation ) {
							$this->echo_item( $variation );
						}
						unset( $variation );
					}
					continue;
				}
				$this->echo_item( $product );
			}

			$count = count( $products );
			unset( $products );

			// Tur başına runtime (kalıcı olmayan) nesne cache'ini boşalt: 10 binlerce üründe
			// WP'nin post/meta cache'i yoksa bellek şişer.
			if ( function_exists( 'wp_cache_flush_runtime' ) ) {
				wp_cache_flush_runtime();
			}
			if ( function_exists( 'flush' ) ) {
				flush();
			}

			++$page;
		} while ( $count === self::BATCH );

		echo "</channel>\n";
		echo "</rss>\n";
	}

	/** Tek ürün/varyasyonu `<item>` olarak yazar. Uygun değilse hiçbir şey yazmaz. */
	private function echo_item( WC_Product $product ) {
		$xml = self::item_xml( self::product_payload( $product ) );
		if ( '' !== $xml ) {
			echo $xml; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- item_xml() XML-kaçışlı üretir
		}
	}

	/* ---------------------------------------------------------------------
	 * Akakçe feed (aynı ürün sorgusu, Akakçe şeması)
	 * ------------------------------------------------------------------- */

	public function serve_akakce_feed( WP_REST_Request $request ) {
		$cfg   = $this->config();
		$token = (string) $request['token'];
		if ( empty( $cfg['enabled'] ) || '' === (string) $cfg['token'] || ! hash_equals( (string) $cfg['token'], $token ) ) {
			return new WP_Error( 'vst_merchant_404', __( 'Feed bulunamadı.', 'velocity-storefront' ), array( 'status' => 404 ) );
		}
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_products' ) ) {
			return new WP_Error( 'vst_no_wc', __( 'WooCommerce etkin değil.', 'velocity-storefront' ), array( 'status' => 409 ) );
		}
		$cached = ( 'scheduled' === $cfg['cache_mode'] ) ? $this->cached_file( 'akakce' ) : '';
		if ( '' !== $cached ) {
			$this->serve_cached( $cached );
		}
		$this->stream_akakce_feed();
		exit;
	}

	private function stream_akakce_feed() {
		if ( function_exists( 'wc_set_time_limit' ) ) {
			wc_set_time_limit( 0 );
		}
		header_remove( 'X-Robots-Tag' );
		nocache_headers();
		header( 'Content-Type: application/xml; charset=utf-8' );

		echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
		echo "<products>\n";

		$page = 1;
		do {
			$products = wc_get_products(
				array( 'status' => 'publish', 'limit' => self::BATCH, 'page' => $page, 'orderby' => 'ID', 'order' => 'ASC', 'return' => 'objects' )
			);
			foreach ( $products as $product ) {
				if ( ! $product instanceof WC_Product ) {
					continue;
				}
				if ( $product->is_type( 'variable' ) ) {
					foreach ( $product->get_children() as $child_id ) {
						$variation = wc_get_product( $child_id );
						if ( $variation ) {
							$x = self::akakce_item_xml( $variation );
							if ( '' !== $x ) {
								echo $x; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- akakce_item_xml() kaçışlı üretir
							}
						}
						unset( $variation );
					}
					continue;
				}
				$x = self::akakce_item_xml( $product );
				if ( '' !== $x ) {
					echo $x; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- akakce_item_xml() kaçışlı üretir
				}
			}
			$count = count( $products );
			unset( $products );
			if ( function_exists( 'wp_cache_flush_runtime' ) ) {
				wp_cache_flush_runtime();
			}
			if ( function_exists( 'flush' ) ) {
				flush();
			}
			++$page;
		} while ( $count === self::BATCH );

		echo "</products>\n";
	}

	/**
	 * Tek ürünü Akakçe `<product>` bloğu olarak üretir (fiyat + görsel ZORUNLU, yoksa boş).
	 * Ortak veriyi product_payload()'tan alır; kargo mağazanın ücretsiz-kargo eşiği + sabit ücretinden
	 * (vst_free_min / vst_flat_cost — checkout ile tutarlı) türetilir.
	 */
	public static function akakce_item_xml( $product ) {
		$d = self::product_payload( $product );
		if ( ! is_array( $d ) || '' === $d['price'] || '' === $d['image'] ) {
			return '';
		}
		// Kategori (varyasyonda ÜST ürünün kategorisi).
		$cat_id   = ( $product instanceof WC_Product && $product->is_type( 'variation' ) ) ? $product->get_parent_id() : $product->get_id();
		$terms    = get_the_terms( $cat_id, 'product_cat' );
		$cat_name = ( is_array( $terms ) && ! empty( $terms ) ) ? $terms[0]->name : __( 'Genel', 'velocity-storefront' );
		// Stok
		$qty = $product->get_stock_quantity();
		if ( null === $qty ) {
			$qty = $product->is_in_stock() ? 10 : 0;
		}
		// Kargo: mağaza ücretsiz-kargo eşiği + sabit ücret.
		$free_min  = (float) get_option( 'vst_free_min', 0 );
		$flat_cost = (float) get_option( 'vst_flat_cost', 0 );
		$ship      = ( $free_min > 0 && (float) $d['price'] >= $free_min ) ? 0.0 : $flat_cost;
		// Ürün bazlı Ücretsiz Kargo (pivoxml kartı) eşikten bağımsız 0.
		if ( class_exists( 'VST_Free_Shipping' ) && VST_Free_Shipping::is_free( $product ) ) {
			$ship = 0.0;
		}
		// Tahmini teslim günü (varsa) — yoksa 0.
		$day = (int) $product->get_meta( '_vt_delivery_days' );
		if ( $day < 0 ) {
			$day = 0;
		}
		// CDATA güvenliği (]]> içeriği CDATA'yı kapatmasın).
		$desc = str_replace( ']]>', ']]]]><![CDATA[>', (string) $d['description'] );

		$x  = "\t<product>\n";
		$x .= "\t\t<sku>" . self::xml( $d['id'] ) . "</sku>\n";
		$x .= "\t\t<name>" . self::xml( self::clamp( $d['title'], 200 ) ) . "</name>\n";
		$x .= "\t\t<url>" . self::xml( $d['link'] ) . "</url>\n";
		$x .= "\t\t<imgUrl>" . self::xml( $d['image'] ) . "</imgUrl>\n";
		$x .= "\t\t<description><![CDATA[" . $desc . "]]></description>\n";
		$x .= "\t\t<price>" . self::xml( $d['price'] ) . "</price>\n";
		$x .= "\t\t<shipPrice>" . number_format( $ship, 2, '.', '' ) . "</shipPrice>\n";
		$x .= "\t\t<dayOfDelivery>" . (int) $day . "</dayOfDelivery>\n";
		$x .= "\t\t<expressDeliveryTime>12</expressDeliveryTime>\n";
		$x .= "\t\t<quantity>" . (int) $qty . "</quantity>\n";
		$x .= "\t\t<productBrand>" . self::xml( $d['brand'] ) . "</productBrand>\n";
		$x .= "\t\t<productCategory>" . self::xml( $cat_name ) . "</productCategory>\n";
		$x .= "\t</product>\n";
		return $x;
	}

	/**
	 * Ortak payload dizisinden `<item>` bloğu üretir (ürün nesnesinden bağımsız → test edilebilir).
	 *
	 * @param array|null $d product_payload() çıktısı.
	 * @return string Uygun değilse boş dize.
	 */
	public static function item_xml( $d ) {
		if ( ! is_array( $d ) || '' === $d['price'] || '' === $d['image'] ) {
			return ''; // g:price ve g:image_link ZORUNLU — eksikse ürünü hiç göndermeyelim
		}

		$out  = "\t<item>\n";
		$out .= self::tag( 'g:id', $d['id'] );
		$out .= self::tag( 'g:title', $d['title'] );
		$out .= self::tag( 'g:description', $d['description'] );
		$out .= self::tag( 'g:link', $d['link'] );
		$out .= self::tag( 'g:image_link', $d['image'] );

		foreach ( array_slice( $d['gallery'], 0, self::MAX_EXTRA_IMAGES ) as $img ) {
			$out .= self::tag( 'g:additional_image_link', $img );
		}

		$out .= self::tag( 'g:availability', $d['availability'] );
		$out .= self::tag( 'g:price', $d['price'] . ' ' . $d['currency'] );
		if ( '' !== $d['sale_price'] ) {
			$out .= self::tag( 'g:sale_price', $d['sale_price'] . ' ' . $d['currency'] );
		}
		$out .= self::tag( 'g:condition', $d['condition'] );
		$out .= self::tag( 'g:brand', $d['brand'] );

		if ( '' !== $d['gtin'] ) {
			$out .= self::tag( 'g:gtin', $d['gtin'] );
		}
		if ( '' !== $d['mpn'] ) {
			$out .= self::tag( 'g:mpn', $d['mpn'] );
		}
		// Google: gtin de yoksa (brand+mpn) de yoksa bunu AÇIKÇA "no" yapmak zorunludur.
		if ( '' === $d['gtin'] && ( '' === $d['mpn'] || '' === $d['brand'] ) ) {
			$out .= self::tag( 'g:identifier_exists', 'no' );
		}

		if ( '' !== $d['item_group_id'] ) {
			$out .= self::tag( 'g:item_group_id', $d['item_group_id'] );
		}
		foreach ( $d['product_type'] as $path ) {
			$out .= self::tag( 'g:product_type', $path );
		}
		if ( '' !== $d['google_product_category'] ) {
			$out .= self::tag( 'g:google_product_category', $d['google_product_category'] );
		}
		// Ürün bazlı Ücretsiz Kargo: Merchant Center kargo ayarını bu ürün için 0'la ezer.
		if ( ! empty( $d['free_shipping'] ) ) {
			$out .= "\t\t<g:shipping>\n\t\t\t<g:country>TR</g:country>\n\t\t\t<g:price>0.00 " . self::xml( $d['currency'] ) . "</g:price>\n\t\t</g:shipping>\n";
		}
		$out .= "\t</item>\n";

		return $out;
	}

	/** `\t\t<tag>escaped</tag>\n` üretir; değer boşsa hiçbir şey üretmez. */
	private static function tag( $name, $value ) {
		$value = (string) $value;
		if ( '' === $value ) {
			return '';
		}
		return "\t\t<" . $name . '>' . self::xml( $value ) . '</' . $name . ">\n";
	}

	/**
	 * XML-güvenli metin. CDATA KULLANMIYORUZ (içerikte `]]>` geçerse belge bozulur);
	 * bunun yerine her şey entity'ye çevrilir — Google her iki biçimi de kabul eder.
	 */
	public static function xml( $text ) {
		$text = (string) $text;
		// Kaynakta `&nbsp;` gibi HTML entity'leri olabilir; XML'de tanımsızdırlar → önce çöz.
		$text = html_entity_decode( $text, ENT_QUOTES, 'UTF-8' );
		$text = wp_check_invalid_utf8( $text, true );
		// XML 1.0'da yasak kontrol karakterleri (tab/LF/CR hariç) belgeyi geçersiz kılar.
		$text = preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $text );
		return htmlspecialchars( $text, ENT_QUOTES | ENT_XML1, 'UTF-8' );
	}

	/* ---------------------------------------------------------------------
	 * ORTAK VERİ KAYNAĞI — feed + JSON-LD aynı diziyi kullanır
	 * ------------------------------------------------------------------- */

	/**
	 * Tek üründen (veya varyasyondan) ortak veri dizisi üretir.
	 *
	 * VST_Schema (JSON-LD) BUNU kullanır; böylece sayfadaki fiyat/stok/marka/gtin/görsel
	 * feed'dekiyle BİREBİR aynıdır.
	 *
	 * @param WC_Product $product Ürün ya da varyasyon.
	 * @return array|null Uygun değilse null.
	 */
	public static function product_payload( $product ) {
		if ( ! class_exists( 'WooCommerce' ) || ! ( $product instanceof WC_Product ) ) {
			return null;
		}
		// Yayınlanmamış / gizli / satın alınamaz ürünler feed'e de sayfaya da girmez.
		if ( 'publish' !== $product->get_status() && 'publish' !== get_post_status( $product->get_parent_id() ? $product->get_parent_id() : $product->get_id() ) ) {
			return null;
		}
		if ( ! $product->is_purchasable() || 'hidden' === $product->get_catalog_visibility() ) {
			return null;
		}

		$self       = new self();
		$cfg        = $self->config();
		$is_variant = $product->is_type( 'variation' );
		$parent     = $is_variant ? wc_get_product( $product->get_parent_id() ) : null;

		/* --- Başlık --- */
		$title = $product->get_name();
		if ( $is_variant && function_exists( 'wc_get_formatted_variation' ) ) {
			$suffix = wc_get_formatted_variation( $product, true, false );
			if ( '' !== $suffix ) {
				$title .= ' - ' . $suffix;
			}
		}
		$title = self::clamp( $title, self::MAX_TITLE );

		/* --- Açıklama (HTML temizlenmiş) --- */
		$raw = $product->get_description();
		if ( '' === trim( (string) $raw ) && $parent ) {
			$raw = $parent->get_description();
		}
		if ( '' === trim( (string) $raw ) ) {
			$raw = $product->get_short_description();
		}
		if ( '' === trim( (string) $raw ) && $parent ) {
			$raw = $parent->get_short_description();
		}
		if ( '' === trim( (string) $raw ) ) {
			$raw = $title; // g:description ZORUNLU
		}
		$description = self::clamp( wp_strip_all_tags( strip_shortcodes( (string) $raw ), true ), self::MAX_DESCRIPTION );

		/* --- Görseller --- */
		$image_id = $product->get_image_id();
		if ( ! $image_id && $parent ) {
			$image_id = $parent->get_image_id();
		}
		$image = $image_id ? (string) wp_get_attachment_image_url( $image_id, 'full' ) : '';

		$gallery_src = $parent ? $parent : $product;
		$gallery     = array();
		foreach ( (array) $gallery_src->get_gallery_image_ids() as $gid ) {
			$url = wp_get_attachment_image_url( $gid, 'full' );
			if ( $url && $url !== $image ) {
				$gallery[] = (string) $url;
			}
		}

		/* --- Fiyat (KDV DAHİL, kargo hariç) --- */
		$regular = $product->get_regular_price();
		$sale    = $product->get_sale_price();

		$price_base = ( '' !== $regular && null !== $regular ) ? $regular : $product->get_price();
		$price      = self::money( self::with_tax( $product, $price_base ) );

		$sale_price = '';
		if ( $product->is_on_sale() && '' !== $sale && null !== $sale && (float) $sale < (float) $price_base ) {
			$sale_price = self::money( self::with_tax( $product, $sale ) );
		}

		/* --- Stok --- */
		$availability = 'out_of_stock';
		if ( 'yes' === $product->get_meta( '_vst_preorder' ) ) {
			$availability = 'preorder';
		} elseif ( $product->is_on_backorder( 1 ) ) {
			$availability = 'backorder';
		} elseif ( $product->is_in_stock() ) {
			$availability = 'in_stock';
		}

		/* --- Kimlikler --- */
		$sku = (string) $product->get_sku();
		// GTIN varyasyona ÖZELDİR; parent'tan miras alınırsa varyantlar aynı GTIN'i
		// paylaşır ve Merchant "duplicate GTIN" ile reddeder. Bu yüzden fallback yok.
		$gtin = self::gtin( $product );
		$mpn  = self::first_meta( $product, array( '_vst_mpn', '_mpn', 'mpn', '_manufacturer_part_number' ) );
		if ( '' === $mpn && $parent ) {
			$mpn = self::first_meta( $parent, array( '_vst_mpn', '_mpn', 'mpn', '_manufacturer_part_number' ) );
		}

		/* --- Marka (+ Google Merchant muadil koruması) --- */
		// _vst_brand = PivoXML'in yazdığı ÜRETİCİ markası (ör. PRINTPEN). Sitedeki marka OEM ise (muadil ürüne yanlış
		// marka) ya da geçersizse ("HP;CANON") feed/JSON-LD'de üretici markası kullanılır; OEM ile başlayan muadil
		// başlığı düzeltilir. Bkz. VST_Merchant_Policy (SaaS lib/merchantPolicy.ts ile aynı kural).
		$src   = $parent ? $parent : $product;
		$maker = self::first_meta( $src, array( '_vst_brand' ) );
		$g     = VST_Merchant_Policy::guard( $title, self::brand( $src ), $maker );
		$title = self::clamp( $g['title'], self::MAX_TITLE );
		$brand = '' !== $g['brand'] ? $g['brand'] : $self->brand_fallback();

		/* --- Kategori yolu --- */
		$product_type = self::category_paths( $parent ? $parent->get_id() : $product->get_id() );

		$condition = (string) $product->get_meta( '_vst_condition' );
		if ( ! in_array( $condition, array( 'new', 'refurbished', 'used' ), true ) ) {
			$condition = 'new';
		}

		$data = array(
			'id'                      => '' !== $sku ? $sku : (string) $product->get_id(),
			'sku'                     => $sku,
			'product_id'              => (string) $product->get_id(),
			'title'                   => $title,
			'description'             => $description,
			'link'                    => (string) $product->get_permalink(),
			'image'                   => $image,
			'gallery'                 => $gallery,
			'availability'            => $availability,
			'price'                   => $price,
			'sale_price'              => $sale_price,
			'currency'                => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : 'TRY',
			'brand'                   => $brand,
			'gtin'                    => $gtin,
			'mpn'                     => $mpn,
			'condition'               => $condition,
			'item_group_id'           => $is_variant ? (string) $product->get_parent_id() : '',
			'product_type'            => $product_type,
			'google_product_category' => (string) $cfg['google_category'],
			'free_shipping'           => class_exists( 'VST_Free_Shipping' ) && VST_Free_Shipping::is_free( $product ),
			// JSON-LD'deki priceValidUntil için: indirim bitişi varsa o, yoksa +1 yıl.
			'price_valid_until'       => self::price_valid_until( $product ),
		);

		/**
		 * Feed ve JSON-LD'nin ORTAK verisini değiştirmek için tek kanca.
		 * Burada değişen değer iki çıktıda da aynı anda değişir (tutarlılık korunur).
		 */
		return apply_filters( 'vst_merchant_payload', $data, $product );
	}

	/* ---------------------------------------------------------------------
	 * Yardımcılar
	 * ------------------------------------------------------------------- */

	/** KDV dâhil fiyat. WooCommerce yoksa/hesaplayamazsa ham değeri döndürür. */
	private static function with_tax( WC_Product $product, $amount ) {
		if ( '' === $amount || null === $amount ) {
			return '';
		}
		if ( function_exists( 'wc_get_price_including_tax' ) ) {
			return wc_get_price_including_tax( $product, array( 'price' => $amount ) );
		}
		return $amount;
	}

	/** "109.14" — nokta ondalık, binlik ayraç YOK (Google şartı). */
	private static function money( $amount ) {
		if ( '' === $amount || null === $amount ) {
			return '';
		}
		return number_format( (float) $amount, 2, '.', '' );
	}

	/** Metni boşluk-normalize edip sınıra kırpar. */
	private static function clamp( $text, $max ) {
		$text = (string) $text;
		// /u modifikatörü bozuk UTF-8'de null döndürür → metni kaybetmemek için geri düş.
		$normalized = preg_replace( '/\s+/u', ' ', $text );
		$text       = trim( null === $normalized ? $text : $normalized );
		if ( mb_strlen( $text, 'UTF-8' ) > $max ) {
			$text = trim( mb_substr( $text, 0, $max, 'UTF-8' ) );
		}
		return $text;
	}

	/** İlk dolu meta değeri. */
	private static function first_meta( WC_Product $product, array $keys ) {
		foreach ( $keys as $key ) {
			$val = $product->get_meta( $key );
			if ( is_scalar( $val ) && '' !== trim( (string) $val ) ) {
				return trim( (string) $val );
			}
		}
		return '';
	}

	/**
	 * GTIN/barkod. Önce WooCommerce 9.2+ yerleşik alanı (`global_unique_id`), sonra
	 * yaygın eklenti meta anahtarları. Geçersiz uzunluk Merchant'ta ürünü reddettirdiği
	 * için 8/12/13/14 hane dışındakiler ELENİR.
	 */
	private static function gtin( WC_Product $product ) {
		$gtin   = '';
		$native = is_callable( array( $product, 'get_global_unique_id' ) );
		if ( $native ) {
			$gtin = (string) $product->get_global_unique_id();
		}
		if ( '' === trim( $gtin ) ) {
			// `_global_unique_id` WooCommerce 9.2+'da İÇ meta anahtarıdır: get_meta ile okumak WP_DEBUG'da uyarı verir
			// (Pivomart ekibi raporu). Yerleşik alan varsa zaten yukarıda okundu; yalnız eski WooCommerce'te meta'dan oku.
			$keys = array( '_wc_gtin', 'hwp_var_gtin', '_vst_gtin', 'gtin', '_gtin', 'barcode', '_barcode' );
			if ( ! $native ) {
				array_splice( $keys, 1, 0, array( '_global_unique_id' ) );
			}
			$gtin = self::first_meta( $product, $keys );
		}
		$gtin = preg_replace( '/[^0-9]/', '', (string) $gtin );
		return in_array( strlen( $gtin ), array( 8, 12, 13, 14 ), true ) ? $gtin : '';
	}

	/**
	 * Marka adı. Sırayla: WooCommerce 9.4+ `product_brand` taksonomisi, yaygın marka
	 * eklentileri, "marka/brand" ürün özniteliği, `_vst_brand` meta.
	 */
	private static function brand( WC_Product $product ) {
		foreach ( array( 'product_brand', 'pwb-brand', 'yith_product_brand', 'pa_marka', 'pa_brand' ) as $taxonomy ) {
			if ( ! taxonomy_exists( $taxonomy ) ) {
				continue;
			}
			$terms = get_the_terms( $product->get_id(), $taxonomy );
			if ( $terms && ! is_wp_error( $terms ) ) {
				$first = reset( $terms );
				if ( $first && '' !== $first->name ) {
					return $first->name;
				}
			}
		}
		foreach ( array( 'marka', 'brand', 'Marka', 'Brand' ) as $attr ) {
			$val = $product->get_attribute( $attr );
			if ( is_string( $val ) && '' !== trim( $val ) ) {
				// Çoklu değerde ilkini al ("A, B" → "A").
				$parts = explode( ',', $val );
				return trim( $parts[0] );
			}
		}
		return self::first_meta( $product, array( '_vst_brand', '_brand' ) );
	}

	/** "Üst Kategori > Alt Kategori" yolları (en fazla 5). */
	private static function category_paths( $product_id ) {
		$paths = array();
		$terms = get_the_terms( $product_id, 'product_cat' );
		if ( ! $terms || is_wp_error( $terms ) ) {
			return $paths;
		}
		foreach ( $terms as $term ) {
			$names = array( $term->name );
			// get_ancestors: en yakın üstten köke doğru → başa ekleyerek doğru sıra oluşur.
			foreach ( get_ancestors( $term->term_id, 'product_cat' ) as $ancestor_id ) {
				$ancestor = get_term( $ancestor_id, 'product_cat' );
				if ( $ancestor && ! is_wp_error( $ancestor ) ) {
					array_unshift( $names, $ancestor->name );
				}
			}
			$paths[] = implode( ' > ', $names );
		}
		return array_slice( array_values( array_unique( $paths ) ), 0, 5 );
	}

	/** İndirim bitiş tarihi varsa o, yoksa bugünden 1 yıl sonrası (Y-m-d). */
	private static function price_valid_until( WC_Product $product ) {
		$to = $product->get_date_on_sale_to();
		if ( $to && is_callable( array( $to, 'date' ) ) ) {
			return $to->date( 'Y-m-d' );
		}
		return gmdate( 'Y-m-d', time() + YEAR_IN_SECONDS );
	}
}
