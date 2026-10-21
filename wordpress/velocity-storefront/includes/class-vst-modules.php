<?php
/**
 * Velocity modülleri — hangi özellik sitede çalışır (pivoxml > Site > Ayarlar > Eklenti Modülleri'nden yönetilir).
 *
 * Amaç: eklentiyi checkout'u başka eklentilerle (ör. Hezarfen) özelleştirilmiş eski sitelere de güvenle kurabilmek.
 * Sepet/checkout/sipariş/e-posta/ön yüzü değiştiren her şey bir modüldür ve kapatılabilir; REST uçları (pivoxml
 * bağlantısı, ürün meta'ları, feed) modüllerden bağımsız hep çalışır.
 *
 * İlk kurulum kararı (bir kez verilir, `vst_modules` option'ına yazılır):
 *  - Eklenti zaten kullanılıyorsa (vst_settings var) ya da velocity-theme aktifse → TÜM modüller açık (eski davranış).
 *  - Aksi hâlde (yeni kurulum, başka tema) → GÜVENLİ MOD: checkout'a ve görünüme dokunan modüller kapalı başlar;
 *    yalnız güvenli olanlar (ücretsiz kargo, Fiyat Sorunuz) açık. Eklenti aktif edildiği ilk istekte bile
 *    checkout'a müdahale etmez — panelden ayar gelmesini beklemez.
 *
 * @package VelocityStorefront
 */

defined( 'ABSPATH' ) || exit;

class VST_Modules {

	const OPTION = 'vst_modules';

	/** @var array|null İstek içi önbellek. */
	private static $cache = null;

	/**
	 * Modül kataloğu: anahtar => [etiket, açıklama, güvenli-mod varsayılanı].
	 * Panel listeyi /status'tan okur; yeni modül eklerken yalnız buraya eklemek yeter.
	 */
	public static function catalog() {
		return array(
			'free_shipping'   => array( 'Ücretsiz Kargo', 'Ücretsiz kargolu ürün içeren siparişte kargo ücreti 0 olur (kargo yöntemleri silinmez, ücretleri sıfırlanır).', true ),
			'ask_price'       => array( 'Fiyat Sorunuz', 'Stokta olmayan ve işaretli ürünlerde fiyat yerine "Fiyat Sorunuz" gösterir.', true ),
			'checkout'        => array( 'Checkout alanları', 'Türkiye il/ilçe alanları, alan sırası, kart ile ödeme önceliği, sepette kupon akordeonu.', false ),
			'contracts'       => array( 'Sözleşmeler', 'Ön bilgilendirme / mesafeli satış sözleşmesi onayı, siparişe dondurma ve e-posta eki.', false ),
			'bundle'          => array( 'Adet paketi ve minimum adet', 'Ürün sayfasında paket seçici; sepette paket fiyatı ve adet katı zorlaması.', false ),
			'min_order'       => array( 'Minimum sipariş tutarı', 'Sepet tutarı alt sınırın altındaysa siparişi engeller.', false ),
			'excel_offers'    => array( 'Excel teklifleri', 'Excel teklif kotası ve güvenlik stoğu (sepet/checkout kontrolü).', false ),
			'live_shopping'   => array( 'Canlı alışveriş', 'Ziyaretçi/sepet takibi ve canlı alışveriş paneli.', false ),
			'order_statuses'  => array( 'Sipariş durumları ve kargo takibi', 'Özel sipariş durumları, siparişte kargo takip bilgisi ve [velocity_kargo_takip].', false ),
			'mail'            => array( 'E-posta (SMTP)', "Sitenin e-postalarını Velocity SMTP ayarıyla gönderir; gönderen adı/adresi.", false ),
			'templates'       => array( 'Klasik sepet/checkout şablonu', 'Blok sepet/checkout yerine klasik şablonu zorlar.', false ),
			'schema'          => array( 'Yapısal veri (JSON-LD)', "Ürün şemasını Velocity üretir (WooCommerce'inkini kapatır).", false ),
			'cache'           => array( 'Ürün sayfası önbellek atlama', 'Ürün sayfalarını sayfa önbelleğinden (LiteSpeed) muaf tutar.', false ),
			'product_widgets' => array( 'Ürün sayfası kutuları', "Tahmini teslimat, AI'a sor, WhatsApp, yetkili satıcı kartları.", false ),
			'brand_css'       => array( 'Marka renkleri (CSS)', 'Velocity marka renklerini sitenin <head> kısmına ekler.', false ),
		);
	}

	/** Çözümlenmiş modül durumu (anahtar => bool). İlk çağrıda kurulum kararı verilir ve kaydedilir. */
	public static function all() {
		if ( null !== self::$cache ) {
			return self::$cache;
		}
		$stored = get_option( self::OPTION, null );
		if ( ! is_array( $stored ) ) {
			$stored = self::initial();
			add_option( self::OPTION, $stored, '', true );
		}
		$out = array();
		foreach ( self::catalog() as $key => $def ) {
			// Sonradan eklenen modül: kayıtta yoksa bu sitenin moduna göre varsayılan (güvenli modda güvenli varsayılan).
			$out[ $key ] = isset( $stored[ $key ] ) ? (bool) $stored[ $key ] : ( empty( $stored['_safe'] ) ? true : (bool) $def[2] );
		}
		self::$cache = $out;
		return $out;
	}

	public static function on( $key ) {
		$all = self::all();
		return ! empty( $all[ $key ] );
	}

	/** Kısmi güncelleme (panel). Bilinmeyen anahtarlar yok sayılır. */
	public static function set( array $patch ) {
		$stored = get_option( self::OPTION, array() );
		if ( ! is_array( $stored ) ) {
			$stored = self::initial();
		}
		$cat = self::catalog();
		foreach ( $patch as $key => $val ) {
			if ( isset( $cat[ $key ] ) ) {
				$stored[ $key ] = (bool) $val;
			}
		}
		update_option( self::OPTION, $stored, true );
		self::$cache = null;
		return self::all();
	}

	/** Panel/durum için katalog + durum. */
	public static function describe() {
		$all  = self::all();
		$list = array();
		foreach ( self::catalog() as $key => $def ) {
			$list[] = array( 'key' => $key, 'label' => $def[0], 'description' => $def[1], 'enabled' => $all[ $key ], 'safe_default' => (bool) $def[2] );
		}
		$stored = get_option( self::OPTION, array() );
		return array( 'safe_mode_install' => is_array( $stored ) && ! empty( $stored['_safe'] ), 'items' => $list );
	}

	/** Eklentinin önceki sürümlerinden kalan herhangi bir ayar (vst_*) var mı? Varsa mevcut kurulumdur → eski davranış. */
	private static function has_legacy_options() {
		global $wpdb;
		if ( ! isset( $wpdb ) || ! is_object( $wpdb ) || ! method_exists( $wpdb, 'get_var' ) ) {
			return false;
		}
		$like = $wpdb->esc_like( 'vst_' ) . '%';
		$hit  = $wpdb->get_var( $wpdb->prepare( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s AND option_name <> %s LIMIT 1", $like, self::OPTION ) );
		return ! empty( $hit );
	}

	/** İlk kurulum kararı. */
	private static function initial() {
		$existing = is_array( get_option( 'vst_settings', null ) ) || self::has_legacy_options();
		$our_theme = function_exists( 'get_template' ) && 'velocity-theme' === get_template();
		if ( $existing || $our_theme ) {
			return array( '_safe' => false );
		}
		$out = array( '_safe' => true );
		foreach ( self::catalog() as $key => $def ) {
			$out[ $key ] = (bool) $def[2];
		}
		return $out;
	}
}
