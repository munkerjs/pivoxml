<?php
/**
 * Velocity SaaS'in siteyi uzaktan yönetmesi için REST API (namespace: velocity/v1).
 * Yetki: manage_woocommerce (app-password ile @admin bu yetkiye sahip).
 *
 * Uçlar:
 *   GET  velocity/v1/status                    → eklenti + site yetenek özeti (SaaS doğrulama)
 *   GET  velocity/v1/order-statuses            → tüm sipariş statüleri (yerleşik + özel)
 *   POST velocity/v1/order-statuses            → özel statüleri ekle/güncelle {statuses:[{key,label}]}
 *   POST velocity/v1/orders/{id}/shipment      → siparişi "Kargoya Verildi" yap + takip no yaz
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_REST
 */
class VST_REST {

	/** @var VST_Order_Statuses */
	private $statuses;

	public function __construct( VST_Order_Statuses $statuses ) {
		$this->statuses = $statuses;
	}

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	/** Tüm uçlar için ortak yetki. manage_options: yönetici her zaman sahip (boş sitede de çalışır;
	 *  manage_woocommerce WooCommerce kurulmadan mevcut olmaz). */
	public function permission() {
		return current_user_can( 'manage_options' );
	}

	public function register_routes() {
		register_rest_route(
			VST_REST_NS,
			'/status',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_status' ),
				// PUBLIC: SaaS eklentiyi her kimlik yönteminde (ck/cs dahil) tespit edebilsin diye
				// yetkisiz erişilir. Yalnız yetenek/sürüm bilgisi döner, hassas veri yok.
				'permission_callback' => '__return_true',
			)
		);

		register_rest_route(
			VST_REST_NS,
			'/order-statuses',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_order_statuses' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'set_order_statuses' ),
					'permission_callback' => array( $this, 'permission' ),
				),
			)
		);

		register_rest_route(
			VST_REST_NS,
			'/orders/(?P<id>\d+)/shipment',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'set_shipment' ),
				'permission_callback' => array( $this, 'permission' ),
				'args'                => array(
					'id' => array(
						'validate_callback' => static function ( $param ) {
							return is_numeric( $param );
						},
					),
				),
			)
		);
	}

	/** Eklenti + site yetenek özeti — SaaS "eklenti kurulu mu, neler var" diye buraya bakar. */
	public function get_status() {
		return rest_ensure_response(
			array(
				'ok'                   => true,
				'plugin'               => 'velocity-storefront',
				'growth_api_v1' => class_exists('VST_Growth'),
				'version'              => VST_VERSION,
				'ask_price_when_out_of_stock' => VST_Modules::on( 'ask_price' ),
				'free_shipping_v1'     => VST_Modules::on( 'free_shipping' ),
				'modules_v1'           => true,
				'videos_v1'            => class_exists( 'VST_Videos' ), // POST /videos/sideload (≥0.70.0)
				'customers_v1'         => class_exists( 'VST_Customers' ), // /customers/insight|consents|tiers (≥0.74.0)
				'customers_activity_v1' => method_exists( 'VST_Customers', 'activity' ), // /customers/activity (≥0.75.0)
				'redirects_v1'         => class_exists( 'VST_Redirects' ), // _vst_redirect_to → 301 (≥0.76.0)
				'personalization_v1'   => class_exists( 'VST_Personalization' ), // _vst_personalization alanları (≥0.77.0)
				'modules'              => VST_Modules::describe(),
				'excel_offers_v1' => VST_Modules::on( 'excel_offers' ) && class_exists( 'VST_Excel_Offers' ) && function_exists( 'wc_get_page_id' ) && ! has_block( 'woocommerce/checkout', get_post( wc_get_page_id( 'checkout' ) ) ),
				'wp_version'           => get_bloginfo( 'version' ),
				'wc_active'            => class_exists( 'WooCommerce' ),
				'wc_version'           => defined( 'WC_VERSION' ) ? WC_VERSION : null,
				'elementor_active'     => defined( 'ELEMENTOR_VERSION' ),
				'elementor_pro_active' => defined( 'ELEMENTOR_PRO_VERSION' ),
				'theme'                => get_option( 'stylesheet' ),
				'theme_version'        => (string) wp_get_theme()->get( 'Version' ),
				// Pivomart teması: kurulu/aktif/sürüm + uzaktan ayar API'si (eklenti ≥0.67.0).
				'pivomart'             => class_exists( 'VST_Pivomart' ) ? VST_Pivomart::describe() : null,
				'pivomart_api_v1'      => class_exists( 'VST_Pivomart' ),
				'push_v1'              => class_exists( 'VST_Push' ), // /push* (abone listesi, hedefli bildirim, sepet hatırlatma; ≥0.72.0)
				// PivoAffiliate (affiliate inceleme teması, ≥1.0.0 kendi başına): /pivoaffiliate/* uçları (eklenti ≥0.71.0).
				'pivoaffiliate'        => class_exists( 'VST_PivoAffiliate' ) ? VST_PivoAffiliate::describe() : null,
				'is_block_theme'       => function_exists( 'wp_is_block_theme' ) ? wp_is_block_theme() : false,
				'elementor_meta_rest'  => true, // bu eklenti Elementor meta'sını REST'e açar
			)
		);
	}

	/** Tüm sipariş statüleri. */
	public function get_order_statuses() {
		$builtin = $this->statuses->builtin_statuses();
		$out     = array();
		foreach ( $this->statuses->all_statuses() as $key => $label ) {
			$out[] = array(
				'key'     => $key,
				'label'   => $label,
				'builtin' => array_key_exists( $key, $builtin ),
			);
		}
		return rest_ensure_response( array( 'statuses' => $out ) );
	}

	/** Özel statüleri ekle/güncelle (yerleşikler korunur; option'a yazılır). */
	public function set_order_statuses( WP_REST_Request $request ) {
		$items = $request->get_param( 'statuses' );
		if ( ! is_array( $items ) ) {
			return new WP_Error( 'vst_bad_input', 'statuses dizisi bekleniyor', array( 'status' => 400 ) );
		}
		// Rezerve anahtarlar: kendi yerleşiklerimiz + WooCommerce ÇEKİRDEK statüleri (processing,
		// completed, ...). Çekirdek statülerin üzerine yazılırsa sipariş akışı bozulurdu.
		$reserved = $this->statuses->builtin_statuses();
		if ( function_exists( 'wc_get_order_statuses' ) ) {
			foreach ( array_keys( wc_get_order_statuses() ) as $core_key ) {
				$reserved[ $core_key ] = true; // anahtarlar zaten 'wc-' önekli
			}
		}
		$clean = array();
		foreach ( $items as $item ) {
			$key   = isset( $item['key'] ) ? sanitize_key( $item['key'] ) : '';
			$label = isset( $item['label'] ) ? sanitize_text_field( $item['label'] ) : '';
			if ( '' === $key || '' === $label ) {
				continue;
			}
			// Yerleşik + çekirdek statülerle çakışmayı engelle.
			if ( array_key_exists( 'wc-' . $key, $reserved ) ) {
				continue;
			}
			$clean[] = array(
				'key'   => $key,
				'label' => $label,
			);
		}
		update_option( VST_Order_Statuses::OPTION, $clean, false );

		return rest_ensure_response(
			array(
				'ok'    => true,
				'saved' => count( $clean ),
			)
		);
	}

	/** Siparişi kargoya-verildi yap + takip bilgisi yaz. */
	public function set_shipment( WP_REST_Request $request ) {
		if ( ! function_exists( 'wc_get_order' ) ) {
			return new WP_Error( 'vst_no_wc', 'WooCommerce etkin değil', array( 'status' => 409 ) );
		}
		$order = wc_get_order( (int) $request['id'] );
		if ( ! $order ) {
			return new WP_Error( 'vst_no_order', 'Sipariş bulunamadı', array( 'status' => 404 ) );
		}

		$tracking = sanitize_text_field( (string) $request->get_param( 'tracking_number' ) );
		$carrier  = sanitize_text_field( (string) $request->get_param( 'carrier' ) );
		$url      = esc_url_raw( (string) $request->get_param( 'tracking_url' ) );

		if ( '' !== $tracking ) {
			$order->update_meta_data( VST_Order_Statuses::META_TRACKING_NO, $tracking );
		}
		if ( '' !== $carrier ) {
			$order->update_meta_data( VST_Order_Statuses::META_TRACKING_CARRIER, $carrier );
		}
		if ( '' !== $url ) {
			$order->update_meta_data( VST_Order_Statuses::META_TRACKING_URL, $url );
		}

		// Statü: verilmezse "vst-shipped". set_status 'wc-' prefixsiz slug ister.
		$requested   = sanitize_key( (string) $request->get_param( 'status' ) );
		$status_slug = '' !== $requested ? preg_replace( '/^wc-/', '', $requested ) : 'vst-shipped';

		$note = '' !== $tracking
			? sprintf(
				/* translators: 1: kargo takip no, 2: kargo firması */
				__( 'Kargo takip: %1$s%2$s', 'velocity-storefront' ),
				$tracking,
				'' !== $carrier ? ' (' . $carrier . ')' : ''
			)
			: '';

		$order->set_status( $status_slug, $note );
		$order->save();

		return rest_ensure_response(
			array(
				'ok'              => true,
				'order_id'        => $order->get_id(),
				'status'          => $order->get_status(),
				'tracking_number' => $tracking,
			)
		);
	}
}
