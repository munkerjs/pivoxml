<?php
/**
 * Türk checkout — Hezarfen'in yerini alır.
 *
 * - Fatura tipi: Bireysel (TC Kimlik No) / Kurumsal (Firma + Vergi Dairesi + Vergi No).
 * - Adres: İl (WooCommerce'in native TR eyaletleri) + İlçe (bağımlı dropdown, kendi verimiz) + Mahalle/Semt.
 * - Sözleşme onayları: Ön Bilgilendirme Formu + Mesafeli Satış Sözleşmesi (zorunlu).
 * - Doğrulama (TC algoritması, vergi no, İlçe, sözleşmeler), sipariş meta'sına kayıt, admin + müşteri gösterimi.
 *
 * NOT: KLASİK (shortcode/Elementor Pro Checkout) checkout hedeflenir. Blok-checkout farklı bir API ister;
 * kurulum sırasında checkout sayfası [woocommerce_checkout] shortcode'u/Elementor checkout widget'ı olmalı.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Checkout
 */
class VST_Checkout {

	/** @var array<string,string[]>|null İl => [ilçe...] */
	private $provinces = null;

	public function hooks() {
		add_filter( 'woocommerce_checkout_fields', array( $this, 'modify_fields' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ) );
		add_action( 'woocommerce_review_order_before_submit', array( $this, 'sozlesme_checkboxes' ) );
		add_action( 'woocommerce_checkout_process', array( $this, 'validate' ) );
		add_action( 'woocommerce_checkout_create_order', array( $this, 'save' ), 10, 2 );
		add_action( 'woocommerce_admin_order_data_after_billing_address', array( $this, 'admin_display' ) );
		add_action( 'woocommerce_order_details_after_customer_details', array( $this, 'customer_display' ) );
	}

	/** İl => [ilçe] verisi (bir kez yükle). */
	private function provinces() {
		if ( null === $this->provinces ) {
			$file            = VST_DIR . 'includes/data/tr-provinces.php';
			$data            = is_readable( $file ) ? include $file : array();
			$this->provinces = is_array( $data ) ? $data : array();
		}
		return $this->provinces;
	}

	/** Checkout alanlarını Türkiye'ye göre düzenle. */
	public function modify_fields( $fields ) {
		$b = isset( $fields['billing'] ) ? $fields['billing'] : array();

		$b['billing_fatura_tipi'] = array(
			'type'     => 'select',
			'label'    => __( 'Fatura Tipi', 'velocity-storefront' ),
			'required' => true,
			'class'    => array( 'form-row-wide' ),
			'priority' => 25,
			'options'  => array(
				'bireysel' => __( 'Bireysel', 'velocity-storefront' ),
				'kurumsal' => __( 'Kurumsal', 'velocity-storefront' ),
			),
			'default'  => 'bireysel',
		);
		$b['billing_tckn'] = array(
			'type'              => 'text',
			'label'             => __( 'TC Kimlik No', 'velocity-storefront' ),
			'required'          => true,
			'class'             => array( 'form-row-wide', 'vst-bireysel' ),
			'priority'          => 26,
			'custom_attributes' => array( 'maxlength' => '11', 'inputmode' => 'numeric' ),
		);
		$b['billing_firma'] = array(
			'type'     => 'text',
			'label'    => __( 'Firma Ünvanı', 'velocity-storefront' ),
			'class'    => array( 'form-row-wide', 'vst-kurumsal' ),
			'priority' => 27,
		);
		$b['billing_vergi_dairesi'] = array(
			'type'     => 'text',
			'label'    => __( 'Vergi Dairesi', 'velocity-storefront' ),
			'class'    => array( 'form-row-first', 'vst-kurumsal' ),
			'priority' => 28,
		);
		$b['billing_vergi_no'] = array(
			'type'              => 'text',
			'label'             => __( 'Vergi No', 'velocity-storefront' ),
			'class'             => array( 'form-row-last', 'vst-kurumsal' ),
			'priority'          => 29,
			'custom_attributes' => array( 'maxlength' => '11', 'inputmode' => 'numeric' ),
		);

		// İl = native billing_state (WooCommerce TR eyaletleri). İlçe = kendi bağımlı dropdown'umuz.
		if ( isset( $b['billing_state'] ) ) {
			$b['billing_state']['label']    = __( 'İl', 'velocity-storefront' );
			$b['billing_state']['priority'] = 60;
		}
		$b['billing_ilce'] = array(
			'type'     => 'select',
			'label'    => __( 'İlçe', 'velocity-storefront' ),
			'required' => true,
			'class'    => array( 'form-row-wide', 'address-field' ),
			'priority' => 61,
			'options'  => array( '' => __( 'İlçe seçin…', 'velocity-storefront' ) ),
		);
		if ( isset( $b['billing_city'] ) ) {
			$b['billing_city']['label']    = __( 'Mahalle / Semt', 'velocity-storefront' );
			$b['billing_city']['priority'] = 62;
		}

		$fields['billing'] = $b;
		return $fields;
	}

	/** Checkout JS + il/ilçe verisi. */
	public function enqueue() {
		if ( ! function_exists( 'is_checkout' ) || ! is_checkout() ) {
			return;
		}
		wp_enqueue_script( 'vst-checkout', VST_URL . 'assets/checkout.js', array( 'jquery' ), VST_VERSION, true );
		wp_localize_script(
			'vst-checkout',
			'VST_CHECKOUT',
			array(
				'districts'     => $this->provinces(),
				'selected_ilce' => ( WC()->checkout() ) ? WC()->checkout()->get_value( 'billing_ilce' ) : '',
				'i18n_pick'     => __( 'İlçe seçin…', 'velocity-storefront' ),
			)
		);
	}

	/** Sözleşme onay kutuları (submit'ten önce). */
	public function sozlesme_checkboxes() {
		$onbilgi  = $this->page_link( 'on-bilgilendirme', __( 'Ön Bilgilendirme Formu', 'velocity-storefront' ) );
		$mesafeli = $this->page_link( 'mesafeli-satis-sozlesmesi', __( 'Mesafeli Satış Sözleşmesi', 'velocity-storefront' ) );
		echo '<div class="vst-sozlesme">';
		woocommerce_form_field(
			'vst_sozlesme_onbilgi',
			array(
				'type'     => 'checkbox',
				'required' => true,
				'class'    => array( 'form-row-wide' ),
				// translators: %s: sayfa linki
				'label'    => sprintf( __( '%s\'nu okudum, onaylıyorum.', 'velocity-storefront' ), $onbilgi ),
			),
			WC()->checkout()->get_value( 'vst_sozlesme_onbilgi' )
		);
		woocommerce_form_field(
			'vst_sozlesme_mesafeli',
			array(
				'type'     => 'checkbox',
				'required' => true,
				'class'    => array( 'form-row-wide' ),
				// translators: %s: sayfa linki
				'label'    => sprintf( __( '%s\'ni okudum, onaylıyorum.', 'velocity-storefront' ), $mesafeli ),
			),
			WC()->checkout()->get_value( 'vst_sozlesme_mesafeli' )
		);
		echo '</div>';
	}

	/** Sayfa varsa link, yoksa düz metin döndür. */
	private function page_link( $slug, $text ) {
		$page = get_page_by_path( $slug );
		if ( $page ) {
			return '<a href="' . esc_url( get_permalink( $page ) ) . '" target="_blank" rel="noopener">' . esc_html( $text ) . '</a>';
		}
		return esc_html( $text );
	}

	/** Doğrulama (WooCommerce checkout nonce'u üst katmanda doğrulanmış olarak gelir). */
	public function validate() {
		$tip = isset( $_POST['billing_fatura_tipi'] ) ? sanitize_text_field( wp_unslash( $_POST['billing_fatura_tipi'] ) ) : 'bireysel'; // phpcs:ignore WordPress.Security.NonceVerification

		if ( 'kurumsal' === $tip ) {
			if ( empty( $_POST['billing_firma'] ) || empty( $_POST['billing_vergi_dairesi'] ) || empty( $_POST['billing_vergi_no'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
				wc_add_notice( __( 'Kurumsal fatura için Firma Ünvanı, Vergi Dairesi ve Vergi No zorunludur.', 'velocity-storefront' ), 'error' );
			} else {
				$vno = preg_replace( '/\D/', '', (string) wp_unslash( $_POST['billing_vergi_no'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
				if ( strlen( $vno ) < 10 || strlen( $vno ) > 11 ) {
					wc_add_notice( __( 'Vergi No 10-11 haneli olmalıdır.', 'velocity-storefront' ), 'error' );
				}
			}
		} else {
			$tc = isset( $_POST['billing_tckn'] ) ? preg_replace( '/\D/', '', (string) wp_unslash( $_POST['billing_tckn'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
			if ( ! $this->valid_tckn( $tc ) ) {
				wc_add_notice( __( 'Geçerli bir TC Kimlik No girin (11 hane).', 'velocity-storefront' ), 'error' );
			}
		}

		if ( empty( $_POST['billing_ilce'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			wc_add_notice( __( 'Lütfen İlçe seçin.', 'velocity-storefront' ), 'error' );
		}
		if ( empty( $_POST['vst_sozlesme_onbilgi'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			wc_add_notice( __( 'Ön Bilgilendirme Formu\'nu onaylamalısınız.', 'velocity-storefront' ), 'error' );
		}
		if ( empty( $_POST['vst_sozlesme_mesafeli'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			wc_add_notice( __( 'Mesafeli Satış Sözleşmesi\'ni onaylamalısınız.', 'velocity-storefront' ), 'error' );
		}
	}

	/** Alanları sipariş meta'sına yaz (HPOS uyumlu — order CRUD). */
	public function save( $order, $data ) {
		$keys = array( 'billing_fatura_tipi', 'billing_tckn', 'billing_firma', 'billing_vergi_dairesi', 'billing_vergi_no', 'billing_ilce' );
		foreach ( $keys as $k ) {
			if ( isset( $_POST[ $k ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
				$order->update_meta_data( '_' . $k, sanitize_text_field( wp_unslash( $_POST[ $k ] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
			}
		}
		$order->update_meta_data( '_vst_sozlesme_onay', current_time( 'mysql' ) );
	}

	/** Admin sipariş ekranında Türk fatura bilgileri. */
	public function admin_display( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$tip = $order->get_meta( '_billing_fatura_tipi' );
		if ( ! $tip ) {
			return;
		}
		echo '<div class="vst-invoice"><h3>' . esc_html__( 'Fatura Bilgileri', 'velocity-storefront' ) . '</h3><p>';
		echo '<strong>' . esc_html__( 'Tip', 'velocity-storefront' ) . ':</strong> ' . esc_html( 'kurumsal' === $tip ? __( 'Kurumsal', 'velocity-storefront' ) : __( 'Bireysel', 'velocity-storefront' ) ) . '<br>';
		if ( 'kurumsal' === $tip ) {
			echo esc_html( $order->get_meta( '_billing_firma' ) ) . '<br>';
			echo esc_html( $order->get_meta( '_billing_vergi_dairesi' ) ) . ' — ' . esc_html( $order->get_meta( '_billing_vergi_no' ) ) . '<br>';
		} else {
			echo '<strong>TCKN:</strong> ' . esc_html( $order->get_meta( '_billing_tckn' ) ) . '<br>';
		}
		$ilce = $order->get_meta( '_billing_ilce' );
		if ( $ilce ) {
			echo '<strong>' . esc_html__( 'İlçe', 'velocity-storefront' ) . ':</strong> ' . esc_html( $ilce );
		}
		echo '</p></div>';
	}

	/** Müşteri sipariş detayında fatura tipi. */
	public function customer_display( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$tip = $order->get_meta( '_billing_fatura_tipi' );
		if ( 'kurumsal' !== $tip ) {
			return;
		}
		echo '<p><strong>' . esc_html__( 'Kurumsal Fatura', 'velocity-storefront' ) . ':</strong> ';
		echo esc_html( $order->get_meta( '_billing_firma' ) ) . ' (' . esc_html( $order->get_meta( '_billing_vergi_dairesi' ) ) . ' / ' . esc_html( $order->get_meta( '_billing_vergi_no' ) ) . ')</p>';
	}

	/** TC Kimlik No algoritması (11 hane + sağlama). */
	private function valid_tckn( $tc ) {
		if ( ! preg_match( '/^[1-9][0-9]{10}$/', (string) $tc ) ) {
			return false;
		}
		$d    = array_map( 'intval', str_split( $tc ) );
		$odd  = $d[0] + $d[2] + $d[4] + $d[6] + $d[8];
		$even = $d[1] + $d[3] + $d[5] + $d[7];
		$d10  = ( ( $odd * 7 ) - $even ) % 10;
		$d10  = ( $d10 + 10 ) % 10;
		if ( $d10 !== $d[9] ) {
			return false;
		}
		$sum10 = array_sum( array_slice( $d, 0, 10 ) );
		return ( $sum10 % 10 ) === $d[10];
	}
}
