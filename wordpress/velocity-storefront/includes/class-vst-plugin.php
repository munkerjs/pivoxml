<?php
/**
 * Ana yükleyici (singleton). Modülleri kurar ve hook'larını bağlar.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Plugin
 */
final class VST_Plugin {

	/** @var VST_Plugin|null */
	private static $instance = null;

	/** @var VST_Elementor_Meta */
	public $elementor_meta;

	/** @var VST_Order_Statuses */
	public $order_statuses;

	/** @var VST_REST */
	public $rest;

	/** @var VST_Provision */
	public $provision;

	/** @var VST_Admin */
	public $admin;

	/** @var VST_Checkout */
	public $checkout;

	/** @var VST_Bundle */
	public $bundle;

	/** @var VST_Settings */
	public $settings;

	/** @var VST_Cache */
	public $cache;

	/** @var VST_Templates */
	public $templates;

	/** @var VST_Builder */
	public $builder;
	public $mail;
	public $contracts;
	public $ask_ai;
	public $delivery;
	public $authorized_seller;

	/** @var VST_Header */
	public $header;

	/** @var VST_SideCart */
	public $sidecart;

	/** @var VST_Footer */
	public $footer;

	/** @var VST_Merchant */
	public $merchant;

	/** @var VST_Seo */
	public $seo;

	/** @var VST_Whatsapp */
	public $whatsapp;

	/** @var VST_Schema */
	public $schema;

	/** @var VST_Tracking */
	public $tracking;

	/** @var VST_Carousel */
	public $carousel;

	/** @var VST_Elementor */
	public $elementor;

	/** @var VST_Blocks */
	public $blocks;

	/** @return VST_Plugin */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {}

	/**
	 * Eklentinin KENDİ mağaza görünümü (header + footer + sağdan sepet) render edilsin mi?
	 *
	 * Varsayılan KAPALI: header/footer/sepet TEMANIN işidir; bir eklenti tema chrome'unu
	 * ele geçirmemeli. velocity-theme aktifse zaten kendi chrome'unu sağlar (VST_Header/
	 * VST_Footer/VST_SideCart ayrıca vt_header/vt_footer guard'ıyla da susar). Yalnızca
	 * temanız header/footer/sepet sağlamıyorsa (çıplak bir WooCommerce teması) Görünüm
	 * sekmesinden AÇIN. Geliştirici `vst_storefront_chrome` filtresiyle de ezebilir.
	 */
	public static function storefront_chrome_enabled() {
		$s  = get_option( 'vst_settings', array() );
		$on = is_array( $s ) && ! empty( $s['storefront_chrome'] );
		return (bool) apply_filters( 'vst_storefront_chrome', $on );
	}

	/** Modülleri yükle + hook'ları bağla. */
	public function boot() {
		// Modül kararı her şeyden önce (yeni kurulumda güvenli mod — checkout'a dokunan modüller kapalı başlar).
		require_once VST_DIR . 'includes/class-vst-modules.php';
		$m = array( 'VST_Modules', 'on' );
		require_once VST_DIR . 'includes/class-vst-elementor-meta.php';
		require_once VST_DIR . 'includes/class-vst-order-statuses.php';
		require_once VST_DIR . 'includes/class-vst-rest.php';
		require_once VST_DIR . 'includes/class-vst-provision.php';
		require_once VST_DIR . 'includes/class-vst-checkout.php';
		require_once VST_DIR . 'includes/class-vst-settings.php';
		require_once VST_DIR . 'includes/class-vst-cache.php';
		require_once VST_DIR . 'includes/class-vst-templates.php';
		require_once VST_DIR . 'includes/class-vst-bundle.php';
		require_once VST_DIR . 'includes/class-vst-builder.php';
		require_once VST_DIR . 'includes/class-vst-menus.php';
		require_once VST_DIR . 'includes/class-vst-mail.php';
		require_once VST_DIR . 'includes/class-vst-contracts.php';
		require_once VST_DIR . 'includes/class-vst-ask-price.php';
		if ( $m( 'ask_price' ) ) {
			VST_Ask_Price::hooks();
		}
		require_once VST_DIR . 'includes/class-vst-free-shipping.php';
		if ( $m( 'free_shipping' ) ) {
			VST_Free_Shipping::hooks();
		}
		require_once VST_DIR . 'includes/class-vst-excel-offers.php';
		if ( $m( 'excel_offers' ) ) {
			VST_Excel_Offers::hooks();
		}
		require_once VST_DIR . 'includes/class-vst-live-shopping.php';
		if ( $m( 'live_shopping' ) ) {
			VST_Live_Shopping::hooks();
		}
		require_once VST_DIR . 'includes/class-vst-push.php';
		VST_Push::hooks(); // Pivomart bildirimleri: panelden abone listesi + hedefli gönderim + sepet hatırlatma (≥0.72.0)
		require_once VST_DIR . 'includes/class-vst-growth.php';
		VST_Growth::hooks();
		require_once VST_DIR . 'includes/class-vst-videos.php';
		VST_Videos::hooks();
		require_once VST_DIR . 'includes/class-vst-personalization.php';
		VST_Personalization::hooks(); // ürün kişiselleştirme: isim/not/seçim/renk/görsel/dosya alanları (≥0.77.0)
		require_once VST_DIR . 'includes/class-vst-marketing-contacts.php';
		VST_Marketing_Contacts::hooks();
		require_once VST_DIR . 'includes/class-vst-customers.php';
		VST_Customers::hooks(); // üyelik/ödeme izinleri + kurumsal müşteri tipleri + panel müşteri uçları (≥0.74.0)
		require_once VST_DIR . 'includes/class-vst-ask-ai.php';
		require_once VST_DIR . 'includes/class-vst-delivery.php';
		require_once VST_DIR . 'includes/class-vst-authorized-seller.php';
		require_once VST_DIR . 'includes/class-vst-header.php';
		require_once VST_DIR . 'includes/class-vst-sidecart.php';
		require_once VST_DIR . 'includes/class-vst-footer.php';
		require_once VST_DIR . 'includes/class-vst-merchant-policy.php';
		require_once VST_DIR . 'includes/class-vst-merchant.php';
		require_once VST_DIR . 'includes/class-vst-seo.php';
		require_once VST_DIR . 'includes/class-vst-whatsapp.php';
		require_once VST_DIR . 'includes/class-vst-contact.php';
		require_once VST_DIR . 'includes/class-vst-schema.php';
		require_once VST_DIR . 'includes/class-vst-tracking.php';
		require_once VST_DIR . 'includes/class-vst-carousel.php';
		require_once VST_DIR . 'includes/class-vst-blocks.php';
		require_once VST_DIR . 'includes/class-vst-theme-builder.php';
		require_once VST_DIR . 'includes/class-vst-pivomart.php';
		require_once VST_DIR . 'includes/class-vst-pivoaffiliate.php';
		require_once VST_DIR . 'includes/class-vst-redirects.php';
		require_once VST_DIR . 'includes/elementor/class-vst-elementor.php';

		$this->elementor_meta = new VST_Elementor_Meta();
		$this->order_statuses = new VST_Order_Statuses();
		$this->rest           = new VST_REST( $this->order_statuses );
		$this->provision      = new VST_Provision();
		$this->checkout       = new VST_Checkout();
		$this->settings       = new VST_Settings();
		$this->cache          = new VST_Cache();
		$this->templates      = new VST_Templates();
		$this->bundle         = new VST_Bundle();
		$this->builder        = new VST_Builder();
		$this->mail           = new VST_Mail();
		$this->contracts      = new VST_Contracts();
		$this->ask_ai            = new VST_Ask_AI();
		$this->delivery          = new VST_Delivery();
		$this->authorized_seller = new VST_Authorized_Seller();
		$this->header         = new VST_Header();
		$this->sidecart       = new VST_SideCart();
		$this->footer         = new VST_Footer();
		$this->merchant       = new VST_Merchant();
		$this->seo            = new VST_Seo();
		$this->whatsapp       = new VST_Whatsapp();
		$this->schema         = new VST_Schema();
		$this->tracking       = new VST_Tracking();
		$this->carousel       = new VST_Carousel();
		$this->blocks         = new VST_Blocks();
		new VST_Theme_Builder();
		new VST_Redirects(); // eski ürün adresi → varyasyonlu ürün (301, ≥0.76.0)
		( new VST_Pivomart() )->hooks(); // Pivomart teması uzaktan yönetim (Site > Tasarım)
		( new VST_PivoAffiliate() )->hooks(); // PivoAffiliate teması uzaktan yönetim (Mağaza Kurucu affiliate modu, ≥0.71.0)
		$this->elementor      = new VST_Elementor();

		// Modüle bağlı olanlar kapalıysa yalnız REST uçları (pivoxml bağlantısı) kayıtlı kalır.
		$this->elementor_meta->hooks();
		if ( $m( 'order_statuses' ) ) {
			$this->order_statuses->hooks();
		}
		$this->rest->hooks();
		$this->provision->hooks();
		if ( $m( 'checkout' ) ) {
			$this->checkout->hooks();
		}
		$this->settings->hooks();
		if ( $m( 'cache' ) ) {
			$this->cache->hooks();
		} else {
			add_action( 'rest_api_init', array( $this->cache, 'routes' ) );
		}
		if ( $m( 'templates' ) ) {
			$this->templates->hooks();
		}
		if ( $m( 'bundle' ) ) {
			$this->bundle->hooks();
		} else {
			add_action( 'rest_api_init', array( $this->bundle, 'routes' ) );
		}
		$this->builder->hooks();
		( new VST_Menus() )->hooks();
		( new VST_Contact() )->hooks();
		if ( $m( 'mail' ) ) {
			$this->mail->hooks();
		} else {
			add_action( 'rest_api_init', array( $this->mail, 'routes' ) );
		}
		if ( $m( 'contracts' ) ) {
			$this->contracts->hooks();
		}
		if ( $m( 'product_widgets' ) ) {
			$this->ask_ai->hooks();
			$this->delivery->hooks();
			$this->authorized_seller->hooks();
		}
		$this->header->hooks();
		$this->sidecart->hooks();
		$this->footer->hooks();
		$this->merchant->hooks();
		$this->seo->hooks();
		if ( $m( 'product_widgets' ) ) {
			$this->whatsapp->hooks();
		}
		if ( $m( 'schema' ) ) {
			$this->schema->hooks();
		}
		if ( $m( 'order_statuses' ) ) {
			$this->tracking->hooks();
		}
		$this->carousel->hooks();
		$this->blocks->hooks();
		$this->elementor->hooks();

		if ( is_admin() ) {
			require_once VST_DIR . 'includes/class-vst-admin.php';
			$this->admin = new VST_Admin();
			$this->admin->hooks();
		}

		load_plugin_textdomain( 'velocity-storefront', false, dirname( plugin_basename( VST_FILE ) ) . '/languages' );
	}
}
