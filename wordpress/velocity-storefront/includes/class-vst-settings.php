<?php
/**
 * Site-genel ayarlar — SaaS'ten beslenir (source of truth = Velocity SaaS).
 *
 * Kullanıcı config'i SaaS panelinden SİTE-BAĞIMSIZ girer; SaaS her siteye `velocity/v1/settings`
 * ile push eder. Eklenti bunları option'da tutar ve uygular. Per-ürün override (metabox) yine geçerli.
 *
 * Şu anki ayarlar:
 *   - min_order_qty    : mağaza-geneli minimum ürün adedi (per-ürün metabox ezebilir)
 *   - min_order_amount : minimum sepet ara toplamı (₺); 0 = sınır yok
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

	/** @return array Varsayılanlarla birleşik ayarlar. */
	public function all() {
		$data = get_option( self::OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		return wp_parse_args(
			$data,
			array(
				'min_order_qty'    => 1,
				'min_order_amount' => 0,
				'force_classic'    => true,
				// Marka kiti: SaaS'ten gelen palet (renkler). Ön yüzde CSS değişkeni olarak yayılır.
				'brand_kit'        => array( 'accent' => '', 'primary' => '', 'bg' => '', 'text' => '' ),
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

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		add_action( 'woocommerce_check_cart_items', array( $this, 'enforce_min_order_amount' ) );
		add_action( 'wp_head', array( $this, 'output_brand_css' ), 99 );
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
			if ( '' !== $val && preg_match( '/^#?[0-9a-fA-F]{3,8}$/', $val ) ) {
				$vars[] = $cssVar . ':' . ( '#' === $val[0] ? $val : '#' . $val );
			}
		}
		if ( $vars ) {
			echo "\n<style id=\"vst-brand\">:root{" . esc_html( implode( ';', $vars ) ) . "}</style>\n";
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
		if ( null !== $request->get_param( 'force_classic' ) ) {
			$cur['force_classic'] = (bool) $request->get_param( 'force_classic' );
		}
		$kit = $request->get_param( 'brand_kit' );
		if ( is_array( $kit ) ) {
			$clean = array();
			foreach ( array( 'accent', 'primary', 'bg', 'text' ) as $k ) {
				$clean[ $k ] = isset( $kit[ $k ] ) ? sanitize_text_field( (string) $kit[ $k ] ) : '';
			}
			$cur['brand_kit'] = $clean;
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
