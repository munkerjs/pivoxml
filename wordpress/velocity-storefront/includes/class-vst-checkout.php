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
		// Hesabım > Adresler formu: ödeme sayfasıyla aynı İl → İlçe bağlı seçim (tema ekibi isteği; Pivomart uyumu).
		add_filter( 'woocommerce_billing_fields', array( $this, 'account_billing_fields' ), 20 );
		add_filter( 'woocommerce_shipping_fields', array( $this, 'account_shipping_fields' ), 20 );
		add_action( 'woocommerce_customer_save_address', array( $this, 'account_save_address' ), 10, 2 );
		add_filter( 'woocommerce_states', array( $this, 'reorder_tr_states' ) );
		add_filter( 'default_checkout_billing_country', array( $this, 'default_tr_country' ) );
		add_filter( 'default_checkout_shipping_country', array( $this, 'default_tr_country' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ) );
		add_action( 'woocommerce_review_order_before_submit', array( $this, 'sozlesme_checkboxes' ) );
		add_action( 'wp_ajax_vst_doc_preview', array( $this, 'ajax_doc_preview' ) );
		add_action( 'wp_ajax_nopriv_vst_doc_preview', array( $this, 'ajax_doc_preview' ) );
		add_action( 'woocommerce_checkout_process', array( $this, 'validate' ) );
		add_action( 'woocommerce_checkout_create_order', array( $this, 'save' ), 10, 2 );
		add_action( 'admin_init', array( $this, 'backfill_tax_meta' ) );
		add_action( 'woocommerce_admin_order_data_after_billing_address', array( $this, 'admin_display' ) );
		add_filter( 'woocommerce_admin_billing_fields', array( $this, 'admin_billing_fields' ) );
		add_filter( 'woocommerce_admin_shipping_fields', array( $this, 'admin_shipping_fields' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'admin_order_assets' ) );
		add_action( 'woocommerce_order_details_after_customer_details', array( $this, 'customer_display' ) );
		// WC'nin checkout gizlilik ilkesi metnini KALDIR ("Your personal data will be used…") — kendi
		// sözleşme onaylarımız var.
		add_filter( 'woocommerce_get_privacy_policy_text', array( $this, 'strip_checkout_privacy_text' ), 10, 2 );
		// Kredi kartı ödeme yöntemi (varsa) ilk sırada + varsayılan seçili gelsin (bacs/havale değil).
		add_filter( 'woocommerce_available_payment_gateways', array( $this, 'card_gateway_first' ) );
		// Sepet kupon alanı mobilde accordion ("Kuponunuz var mı?") — TEMA BAĞIMSIZ.
		add_action( 'wp_enqueue_scripts', array( $this, 'cart_coupon_assets' ) );
	}

	/** Sepet sayfası kupon alanını mobilde accordion yapar (tema-bağımsız satır içi CSS/JS; harici dosya yok). */
	public function cart_coupon_assets() {
		if ( is_admin() || ! function_exists( 'is_cart' ) || ! is_cart() ) {
			return;
		}
		$css = '.vst-coupon-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin:0 0 12px;padding:12px 14px;cursor:pointer;background:#fff;border:1px solid #e5e7eb;border-radius:10px;font:inherit;font-size:14px;line-height:1.35;color:#111827;text-align:left}'
			. '.vst-coupon-toggle b{font-weight:700}'
			. '.vst-coupon-caret{flex:0 0 auto;font-size:16px;color:#e2401c;transition:transform .2s}'
			. '.vst-coupon-toggle.is-open .vst-coupon-caret{transform:rotate(180deg)}'
			. '@media(min-width:769px){.vst-coupon-toggle{display:none!important}}'
			// Mobilde: işaretlenmiş kupon alanı kapalıyken CSS ile gizli (JS zamanlaması/jQuery'den bağımsız; doğal display bozulmaz).
			. '@media(max-width:768px){.woocommerce-cart .coupon.vst-coupon-acc:not(.vst-coupon-open){display:none!important}}';
		wp_register_style( 'vst-cart-coupon', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-cart-coupon' );
		wp_add_inline_style( 'vst-cart-coupon', $css );

		// Gizleme CSS ile (marker sınıfı) → JS zamanlaması/jQuery gerekmez. JS yalnız marker+toggle ekler; AJAX
		// güncellemesinde MutationObserver ile yeni kupon alanını tekrar işaretler (jQuery bağımsız).
		$js = '(function(){'
			. 'function el(){return document.querySelector(".woocommerce-cart .coupon");}'
			. 'function ensure(){var c=el();if(!c)return;c.classList.add("vst-coupon-acc");'
			. 'var p=c.previousElementSibling;if(p&&p.classList&&p.classList.contains("vst-coupon-toggle"))return;'
			. 'var t=document.createElement("button");t.type="button";t.className="vst-coupon-toggle";t.setAttribute("aria-expanded","false");'
			. 't.innerHTML="<span>Kuponunuz var mı? <b>Kupon kodu girin</b></span><span class=\\"vst-coupon-caret\\">▾</span>";'
			. 'c.parentNode.insertBefore(t,c);}'
			. 'ensure();'
			. 'if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",ensure);}'
			. 'document.addEventListener("click",function(e){var t=e.target.closest?e.target.closest(".vst-coupon-toggle"):null;if(!t)return;e.preventDefault();'
			. 'var c=el();if(!c)return;var open=!c.classList.contains("vst-coupon-open");c.classList.toggle("vst-coupon-open",open);'
			. 't.classList.toggle("is-open",open);t.setAttribute("aria-expanded",open?"true":"false");});'
			. 'if(window.MutationObserver){var s=false;new MutationObserver(function(){if(s)return;s=true;setTimeout(function(){s=false;var c=el();if(c&&!c.classList.contains("vst-coupon-acc")){ensure();}},50);}).observe(document.body,{childList:true,subtree:true});}'
			. '})();';
		wp_register_script( 'vst-cart-coupon', false, array(), VST_VERSION, true );
		wp_enqueue_script( 'vst-cart-coupon' );
		wp_add_inline_script( 'vst-cart-coupon', $js );
	}

	/**
	 * Etkin bir kredi-kartı geçidini ödeme listesinde İLK sıraya taşır. WC, listeye açık seçim yoksa
	 * ilk geçidi varsayılan işaretlediği için bu tek filtre hem SIRAYI hem VARSAYILANI düzeltir.
	 * Kart geçidi id/başlık kalıbıyla bulunur (tek bir id'ye sabitlenmez); kart yoksa sıra değişmez.
	 */
	public function card_gateway_first( $gateways ) {
		if ( ! is_array( $gateways ) || count( $gateways ) < 2 ) {
			return $gateways;
		}
		// ÖNCE ele: kapıda ödeme / havale / nakit gibi ÇEVRİMİÇİ-KART OLMAYAN geçitler ("Kapıda Kredi Kartı"
		// da 'kredi' içerir ama online kart DEĞİL → bunları asla başa alma).
		$exclude  = array( 'cod', 'kapıda', 'kapida', 'kapi', 'nakit', 'havale', 'eft', 'banka', 'bacs', 'cheque', 'money_order', 'transfer' );
		// SONRA eşleştir: bilinen çevrimiçi kart geçitleri (id/başlık) + "kredi kart"/"credit card" ifadesi.
		$patterns = array( 'iyzico', 'paytr', 'stripe', 'craftgate', 'param', 'sipay', 'payten', 'moka', 'shopier', 'ininal', 'vallet', 'birlesik', 'esnekpos', 'kredi kart', 'kredi karti', 'credit card', 'creditcard' );
		$card_id  = '';
		foreach ( $gateways as $id => $gw ) {
			$hay = strtolower( (string) $id . ' ' . ( is_object( $gw ) && method_exists( $gw, 'get_title' ) ? (string) $gw->get_title() : '' ) );
			$skip = false;
			foreach ( $exclude as $x ) {
				if ( false !== strpos( $hay, $x ) ) {
					$skip = true;
					break;
				}
			}
			if ( $skip ) {
				continue;
			}
			foreach ( $patterns as $p ) {
				if ( false !== strpos( $hay, $p ) ) {
					$card_id = $id;
					break 2;
				}
			}
		}
		if ( '' === $card_id || ! isset( $gateways[ $card_id ] ) ) {
			return $gateways; // kart geçidi yok → mevcut sırayı bozma
		}
		$card = $gateways[ $card_id ];
		unset( $gateways[ $card_id ] );
		return array( $card_id => $card ) + $gateways; // kart başa, kalan sıra korunur
	}

	/** Checkout gizlilik ilkesi metnini boşalt (WC alt bilgisi). */
	public function strip_checkout_privacy_text( $text, $type ) {
		return 'checkout' === $type ? '' : $text;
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

	/**
	 * Checkout alanlarını Türkiye'ye göre düzenle — SIRA + rename + gizle (istek):
	 * Ad(10)/Soyad(20) · E-posta(22) · Telefon(24, zorunlu) · [Ülke gizli 30] · İl(40) · İlçe(45) ·
	 * [Mahalle/Semt gizli, ilçeden dolar 46] · Açık Adres(50) · Fatura Tipi(60) · TC opsiyonel(62) · Kurumsal(64-68).
	 */
	public function modify_fields( $fields ) {
		$b = isset( $fields['billing'] ) ? $fields['billing'] : array();

		if ( isset( $b['billing_first_name'] ) ) { $b['billing_first_name']['priority'] = 10; }
		if ( isset( $b['billing_last_name'] ) ) { $b['billing_last_name']['priority'] = 20; }
		if ( isset( $b['billing_email'] ) ) {
			$b['billing_email']['priority'] = 22;
			$b['billing_email']['class']    = array( 'form-row-wide' );
		}
		// Telefon ZORUNLU + TR format (maske checkout.js; sunucu validate()'te ≥10 hane).
		if ( isset( $b['billing_phone'] ) ) {
			$b['billing_phone']['required']          = true;
			$b['billing_phone']['priority']          = 24;
			$b['billing_phone']['class']             = array( 'form-row-wide' );
			$b['billing_phone']['placeholder']       = __( '05xx xxx xx xx', 'velocity-storefront' );
			$b['billing_phone']['custom_attributes'] = array( 'inputmode' => 'tel', 'maxlength' => '20', 'autocomplete' => 'tel' );
		}
		// Ülke GİZLE (TR sabit — default_checkout_billing_country filtresi). Alan KALIR (WC vergi/kargo/state için gerekir), CSS gizler.
		if ( isset( $b['billing_country'] ) ) {
			$b['billing_country']['priority'] = 30;
			$b['billing_country']['class']    = array( 'form-row-wide', 'vst-hidden-field' );
		}
		// İl = native billing_state (TR eyaletleri; büyük şehirler başa → reorder_tr_states).
		if ( isset( $b['billing_state'] ) ) {
			$b['billing_state']['label']    = __( 'İl', 'velocity-storefront' );
			$b['billing_state']['priority'] = 40;
			// TAM GENİŞLİK: WC address-i18n.js billing_state (WC-standart alan) sınıfını her güncellemede
			// form-row-wide'a geri yazıyor → 47% float yarışı tutmuyordu. Baştan form-row-wide → tek satır, yarış yok.
			$b['billing_state']['class']    = array( 'form-row-wide', 'address-field' );
		}
		// İlçe = bağımlı dropdown (kendi verimiz). Tam genişlik (İl ile aynı hizada tek satır).
		$b['billing_ilce'] = array(
			'type'     => 'select',
			'label'    => __( 'İlçe', 'velocity-storefront' ),
			'required' => true,
			'class'    => array( 'form-row-wide', 'address-field' ),
			'priority' => 45,
			'options'  => array( '' => __( 'İlçe seçin…', 'velocity-storefront' ) ),
		);
		// Mahalle/Semt (billing_city) GÖRÜNMEZ yapılır — İl+İlçe+Açık Adres yeter (istek). Değeri İLÇE'den JS ile
		// doldurulur (checkout.js) → WC adresinde şehir boş kalmaz, ama kullanıcı ayrı alan doldurmaz.
		if ( isset( $b['billing_city'] ) ) {
			$b['billing_city']['required'] = false;
			$b['billing_city']['priority'] = 46;
			$b['billing_city']['class']    = array( 'form-row-wide', 'vst-hidden-field' );
		}
		// Açık Adres (Sokak → Açık Adres) + ikinci adres satırını kaldır (sadeleştir).
		if ( isset( $b['billing_address_1'] ) ) {
			$b['billing_address_1']['label']       = __( 'Açık Adres', 'velocity-storefront' );
			$b['billing_address_1']['placeholder']  = __( 'Mahalle, cadde/sokak, bina/daire no', 'velocity-storefront' );
			$b['billing_address_1']['priority']    = 50;
			$b['billing_address_1']['class']       = array( 'form-row-wide', 'address-field' );
		}
		unset( $b['billing_address_2'] );
		unset( $b['billing_company'] ); // Kurumsal 'Firma Ünvanı'nı (billing_firma) kullanıyoruz → yerel Firma alanını kaldır (tekrarı önle).
		// Posta kodu KALDIR (fatura + teslimat).
		unset( $b['billing_postcode'] );

		// TESLİMAT ADRESİ ("Farklı bir adrese gönderilsin mi?" açılınca) = FATURA adres bloğuyla AYNI sıra/içerik,
		// yalnız fatura tipi + TC/vergi alanları OLMADAN (onlar faturaya özgü). Ad/Soyad → İl → İlçe → Açık Adres.
		$s = isset( $fields['shipping'] ) ? $fields['shipping'] : array();
		if ( isset( $s['shipping_first_name'] ) ) { $s['shipping_first_name']['priority'] = 10; }
		if ( isset( $s['shipping_last_name'] ) ) { $s['shipping_last_name']['priority'] = 20; }
		if ( isset( $s['shipping_country'] ) ) {
			$s['shipping_country']['priority'] = 30;
			$s['shipping_country']['class']    = array( 'form-row-wide', 'vst-hidden-field' );
		}
		if ( isset( $s['shipping_state'] ) ) {
			$s['shipping_state']['label']    = __( 'İl', 'velocity-storefront' );
			$s['shipping_state']['priority'] = 40;
			$s['shipping_state']['class']    = array( 'form-row-wide', 'address-field' );
		}
		$s['shipping_ilce'] = array(
			'type'     => 'select',
			'label'    => __( 'İlçe', 'velocity-storefront' ),
			'required' => true, // WC yalnız teslimat adresi AÇIKKEN doğrular
			'class'    => array( 'form-row-wide', 'address-field' ),
			'priority' => 45,
			'options'  => array( '' => __( 'İlçe seçin…', 'velocity-storefront' ) ),
		);
		if ( isset( $s['shipping_city'] ) ) {
			$s['shipping_city']['required'] = false;
			$s['shipping_city']['priority'] = 46;
			$s['shipping_city']['class']    = array( 'form-row-wide', 'vst-hidden-field' ); // değer İlçe'den JS ile
		}
		if ( isset( $s['shipping_address_1'] ) ) {
			$s['shipping_address_1']['label']       = __( 'Açık Adres', 'velocity-storefront' );
			$s['shipping_address_1']['placeholder']  = __( 'Mahalle, cadde/sokak, bina/daire no', 'velocity-storefront' );
			$s['shipping_address_1']['priority']    = 50;
			$s['shipping_address_1']['class']       = array( 'form-row-wide', 'address-field' );
		}
		unset( $s['shipping_address_2'] );
		unset( $s['shipping_company'] );
		unset( $s['shipping_postcode'] );
		$fields['shipping'] = $s;

		// Fatura tipi + kimlik/vergi (SONDA). NOT: firma/vergi alanları required=false — çünkü WC statik-required'ı
		// bireysel'de de zorlar; kurumsal zorunluluğu SUNUCU validate()'te uygulanır (checkout.js göster/gizle).
		$b['billing_fatura_tipi'] = array(
			'type'     => 'select',
			'label'    => __( 'Fatura Tipi', 'velocity-storefront' ),
			'required' => true,
			'class'    => array( 'form-row-wide' ),
			'priority' => 60,
			'options'  => array(
				'bireysel' => __( 'Bireysel', 'velocity-storefront' ),
				'kurumsal' => __( 'Kurumsal', 'velocity-storefront' ),
			),
			'default'  => 'bireysel',
		);
		$b['billing_tckn'] = array(
			'type'              => 'text',
			'label'             => __( 'TC Kimlik No', 'velocity-storefront' ),
			'required'          => false, // bireyselde zorunlu — validate()'te (WC-required kurumsalı kırar)
			'class'             => array( 'form-row-wide', 'vst-bireysel' ),
			'priority'          => 62,
			'custom_attributes' => array( 'maxlength' => '11', 'inputmode' => 'numeric' ),
		);
		$b['billing_firma'] = array(
			'type'     => 'text',
			'label'    => __( 'Firma Ünvanı', 'velocity-storefront' ),
			'required' => false,
			'class'    => array( 'form-row-wide', 'vst-kurumsal' ),
			'priority' => 64,
		);
		$b['billing_vergi_dairesi'] = array(
			'type'     => 'text',
			'label'    => __( 'Vergi Dairesi', 'velocity-storefront' ),
			'required' => false,
			'class'    => array( 'form-row-first', 'vst-kurumsal' ),
			'priority' => 66,
		);
		$b['billing_vergi_no'] = array(
			'type'              => 'text',
			'label'             => __( 'Vergi No', 'velocity-storefront' ),
			'required'          => false,
			'class'             => array( 'form-row-last', 'vst-kurumsal' ),
			'priority'          => 68,
			'custom_attributes' => array( 'maxlength' => '11', 'inputmode' => 'numeric' ),
		);

		$fields['billing'] = $b;
		return $fields;
	}

	/** İl (TR eyaletleri) dropdown'unda büyük şehirleri başa al (İstanbul, Ankara, İzmir). */
	public function reorder_tr_states( $states ) {
		if ( ! isset( $states['TR'] ) || ! is_array( $states['TR'] ) ) {
			return $states;
		}
		$tr  = $states['TR'];
		if ( isset( $tr['TR03'] ) ) {
			$tr['TR03'] = 'Afyonkarahisar'; // WC'deki 'Afyon' etiketini tr-provinces ile eşitle
		}
		$new = array();
		foreach ( array( 'TR34', 'TR06', 'TR35' ) as $code ) { // İstanbul, Ankara, İzmir
			if ( isset( $tr[ $code ] ) ) {
				$new[ $code ] = $tr[ $code ];
			}
		}
		foreach ( $tr as $code => $name ) {
			if ( ! isset( $new[ $code ] ) ) {
				$new[ $code ] = $name;
			}
		}
		$states['TR'] = $new;
		return $states;
	}

	/** Fatura + (aynıysa) teslimat ülkesini TR'ye sabitle (alan gizli). */
	public function default_tr_country() {
		return 'TR';
	}

	/** Checkout JS + il/ilçe verisi. */
	/** Hesabım > Adres düzenleme ekranında mıyız (form gösterimi + kaydetme POST'u). */
	private function is_edit_address() {
		return function_exists( 'is_wc_endpoint_url' ) && is_wc_endpoint_url( 'edit-address' );
	}

	public function account_billing_fields( $fields ) {
		return $this->is_edit_address() ? $this->account_address_fields( $fields, 'billing' ) : $fields;
	}

	public function account_shipping_fields( $fields ) {
		return $this->is_edit_address() ? $this->account_address_fields( $fields, 'shipping' ) : $fields;
	}

	/**
	 * Hesabım > Adresler: İl (WooCommerce TR eyaleti) + İlçe (bağlı açılır liste) + gizli şehir; tek ülkeye satışta
	 * ülke gizlenir. İlçe listesi sunucuda kayıtlı ile göre de doldurulur (JS yokken de seçilebilsin); il değişince
	 * checkout.js yeniler. Kayıtta şehir = ilçe (sipariş kaydıyla aynı — save()).
	 */
	private function account_address_fields( $fields, $prefix ) {
		if ( ! isset( $fields[ $prefix . '_state' ] ) ) {
			return $fields;
		}
		$fields[ $prefix . '_state' ]['label']    = __( 'İl', 'velocity-storefront' );
		$fields[ $prefix . '_state' ]['priority'] = 40;
		$fields[ $prefix . '_state' ]['class']    = array( 'form-row-wide', 'address-field' );

		$options = array( '' => __( 'İlçe seçin…', 'velocity-storefront' ) );
		$user    = get_current_user_id();
		$code    = $user ? (string) get_user_meta( $user, $prefix . '_state', true ) : '';
		$states  = function_exists( 'WC' ) && WC()->countries ? WC()->countries->get_states( 'TR' ) : array();
		$il      = ( $code && is_array( $states ) && isset( $states[ $code ] ) ) ? $states[ $code ] : '';
		$list    = $il ? ( $this->provinces()[ $il ] ?? array() ) : array();
		foreach ( $list as $d ) {
			$options[ $d ] = $d;
		}
		$saved = $user ? (string) get_user_meta( $user, $prefix . '_ilce', true ) : '';
		if ( '' !== $saved && ! isset( $options[ $saved ] ) ) {
			$options[ $saved ] = $saved; // eski/elle yazılmış ilçe kaybolmasın
		}
		$fields[ $prefix . '_ilce' ] = array(
			'type'     => 'select',
			'label'    => __( 'İlçe', 'velocity-storefront' ),
			'required' => true,
			'class'    => array( 'form-row-wide', 'address-field' ),
			'priority' => 45,
			'options'  => $options,
		);
		if ( isset( $fields[ $prefix . '_city' ] ) ) {
			$fields[ $prefix . '_city' ]['required'] = false;
			$fields[ $prefix . '_city' ]['priority'] = 46;
			$fields[ $prefix . '_city' ]['class']    = array( 'form-row-wide', 'vst-hidden-field' );
		}
		if ( isset( $fields[ $prefix . '_address_1' ] ) ) {
			$fields[ $prefix . '_address_1' ]['label']       = __( 'Açık Adres', 'velocity-storefront' );
			$fields[ $prefix . '_address_1' ]['placeholder'] = __( 'Mahalle, cadde/sokak, bina/daire no', 'velocity-storefront' );
		}
		$allowed = function_exists( 'WC' ) && WC()->countries ? WC()->countries->get_allowed_countries() : array();
		if ( isset( $fields[ $prefix . '_country' ] ) && is_array( $allowed ) && 1 === count( $allowed ) ) {
			$fields[ $prefix . '_country' ]['class'] = array( 'form-row-wide', 'vst-hidden-field' );
		}
		return $fields;
	}

	/** Hesabım > Adres kaydı: şehir alanına ilçe yazılır (sipariş adresiyle aynı biçim). */
	public function account_save_address( $user_id, $load_address ) {
		if ( ! in_array( $load_address, array( 'billing', 'shipping' ), true ) ) {
			return;
		}
		$ilce = (string) get_user_meta( $user_id, $load_address . '_ilce', true );
		if ( '' !== $ilce ) {
			update_user_meta( $user_id, $load_address . '_city', $ilce );
		}
	}

	public function enqueue() {
		if ( $this->is_edit_address() ) {
			$this->enqueue_account();
			return;
		}
		if ( ! function_exists( 'is_checkout' ) || ! is_checkout() ) {
			return;
		}
		wp_enqueue_script( 'vst-checkout', VST_URL . 'assets/checkout.js', array( 'jquery' ), VST_VERSION, true );
		// Gizli alan (Ülke/Şehir) kuralını EKLENTİDEN gönder → tema velocity-theme değilse (Astra) de gizlensin.
		wp_register_style( 'vst-checkout-inline', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-checkout-inline' );
		$css  = '.woocommerce-checkout .vst-hidden-field{display:none!important}';
		// (6) "(isteğe bağlı)" metnini gizle → zorunlu alanlarda yalnız * kalır.
		$css .= '.woocommerce-checkout .optional{display:none!important}';
		// (1) İlçe (ve tüm checkout) select'i tam form-control: %100 genişlik + kutu modeli.
		$css .= '.woocommerce-checkout #billing_ilce_field select,.woocommerce-checkout .form-row select{width:100%;box-sizing:border-box}';
		// (4) Kurumsal alanlara görsel zorunlu * (sunucu kurumsalda zorunlu tutar; WC-required yapılırsa bireysel kırılır).
		$css .= '.woocommerce-checkout #billing_firma_field label::after,.woocommerce-checkout #billing_vergi_dairesi_field label::after,.woocommerce-checkout #billing_vergi_no_field label::after,.woocommerce-checkout #billing_tckn_field label::after{content:" *";color:#e2401c}';
		// (Vergi Dairesi + Vergi No genişlik dayatması KALDIRILDI — temanın kendi form-row düzeni geçerli.)
		// Vergi çiftinden SONRAKİ tam-genişlik alanlar yeni satıra insin (float temizle).
		$css .= '.woocommerce-checkout #billing_address_1_field,.woocommerce-checkout #billing_fatura_tipi_field,.woocommerce-checkout #shipping_address_1_field{clear:both!important}';
		// Sözleşme aç bağlantısı: <button> ama LİNK gibi görünsün (buton chrome'u değil) — onay satırında metin-link.
		$css .= '.woocommerce-checkout .vst-doc-open{display:inline;background:none;border:0;padding:0;margin:0;font:inherit;color:#2563eb;text-decoration:underline;cursor:pointer}';
		$css .= '.woocommerce-checkout .vst-doc-open:hover{text-decoration:none}';
		// Sözleşme MODAL'ı — temadan BAĞIMSIZ (eski tema olsa da çalışsın) + header'ın ÜSTÜNDE (max z-index).
		// JS modalı body'ye taşır → stacking-context tuzağı olmaz.
		$css .= 'body.vst-doc-lock{overflow:hidden}';
		$css .= '.vst-doc-modal{position:fixed!important;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px}';
		$css .= '.vst-doc-modal[hidden]{display:none!important}';
		$css .= '.vst-doc-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.55)}';
		$css .= '.vst-doc-box{position:relative;background:#fff;border-radius:12px;width:720px;max-width:100%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden}';
		$css .= '.vst-doc-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;border-bottom:1px solid #e5e7eb;font-size:16px;font-weight:600;flex-shrink:0}';
		$css .= '.vst-doc-close{background:none;border:0;font-size:26px;line-height:1;cursor:pointer;padding:0 4px}';
		$css .= '.vst-doc-body{padding:20px;overflow-y:auto;line-height:1.6}';
		$css .= '.vst-doc-body img{max-width:100%;height:auto}';
		wp_add_inline_style( 'vst-checkout-inline', $css );
		wp_localize_script(
			'vst-checkout',
			'VST_CHECKOUT',
			array(
				'districts'     => $this->provinces(),
				'selected_ilce'          => ( WC()->checkout() ) ? WC()->checkout()->get_value( 'billing_ilce' ) : '',
				'selected_ilce_shipping' => ( WC()->checkout() ) ? WC()->checkout()->get_value( 'shipping_ilce' ) : '',
				'i18n_pick'     => __( 'İlçe seçin…', 'velocity-storefront' ),
				// KANONİK alan sırası (id listesi). WC address-i18n ülke/İl değişince data-priority'yi kendi
				// locale değerleriyle (state:80/city:70/phone:100) EZER → checkout.js bu değişmez listeye göre sıralar.
				'order'         => $this->field_order(),
				// Sözleşme modalı CANLI render: modal açılınca form serialize edilip buraya POST edilir →
				// sepet + girilen fatura + seçili ödeme ile taze HTML döner (statik sayfa-yükü değil).
				'ajax_url'      => admin_url( 'admin-ajax.php' ),
				'doc_nonce'     => wp_create_nonce( 'vst_doc_preview' ),
			)
		);
	}

	/** Hesabım > Adresler: yalnız İl → İlçe bağlı seçim + gizli alan kuralı (ödeme sayfasının sözleşme/sıralama işleri yok). */
	private function enqueue_account() {
		wp_enqueue_script( 'vst-checkout', VST_URL . 'assets/checkout.js', array( 'jquery' ), VST_VERSION, true );
		wp_register_style( 'vst-account-address', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-account-address' );
		wp_add_inline_style( 'vst-account-address', '.woocommerce-account .vst-hidden-field{display:none!important}.woocommerce-account .form-row select{width:100%;box-sizing:border-box}' );
		$user = get_current_user_id();
		wp_localize_script(
			'vst-checkout',
			'VST_CHECKOUT',
			array(
				'districts'              => $this->provinces(),
				'selected_ilce'          => $user ? (string) get_user_meta( $user, 'billing_ilce', true ) : '',
				'selected_ilce_shipping' => $user ? (string) get_user_meta( $user, 'shipping_ilce', true ) : '',
				'i18n_pick'              => __( 'İlçe seçin…', 'velocity-storefront' ),
				'order'                  => array(),
				'ajax_url'               => admin_url( 'admin-ajax.php' ),
				'doc_nonce'              => '',
			)
		);
	}

	/** Fatura alanlarının önceliğe göre SIRALI id listesi ('billing_first_name_field', …). checkout.js sortFields kullanır. */
	private function field_order() {
		$order = array();
		if ( ! WC()->checkout() ) {
			return $order;
		}
		$cmp = function ( $a, $b ) {
			$pa = isset( $a['priority'] ) ? (int) $a['priority'] : 9999;
			$pb = isset( $b['priority'] ) ? (int) $b['priority'] : 9999;
			return $pa - $pb;
		};
		// Hem fatura hem TESLİMAT gruplarını önceliğe göre sırala (teslimat "farklı adres" açılınca aynı düzende gelsin).
		foreach ( array( 'billing', 'shipping' ) as $group ) {
			$gf = WC()->checkout()->get_checkout_fields( $group ); // modify_fields filtresi uygulanmış hâli
			if ( ! is_array( $gf ) ) {
				continue;
			}
			uasort( $gf, $cmp );
			foreach ( array_keys( $gf ) as $key ) {
				$order[] = $key . '_field';
			}
		}
		return $order;
	}

	/** Sözleşme onay kutuları (submit'ten önce) + içerik POPUP'ları (yeni sekme _blank yerine modal). */
	public function sozlesme_checkboxes() {
		$docs = array(
			'onbilgi'  => array( 'slug' => 'on-bilgilendirme', 'title' => __( 'Ön Bilgilendirme Formu', 'velocity-storefront' ), 'field' => 'vst_sozlesme_onbilgi', 'label' => __( "%s'nu okudum, onaylıyorum.", 'velocity-storefront' ) ),
			'mesafeli' => array( 'slug' => 'mesafeli-satis-sozlesmesi', 'title' => __( 'Mesafeli Satış Sözleşmesi', 'velocity-storefront' ), 'field' => 'vst_sozlesme_mesafeli', 'label' => __( "%s'ni okudum, onaylıyorum.", 'velocity-storefront' ) ),
		);

		echo '<div class="vst-sozlesme">';
		foreach ( $docs as $key => $d ) {
			$link = '<button type="button" class="vst-doc-open" data-doc="' . esc_attr( $key ) . '">' . esc_html( $d['title'] ) . '</button>';
			woocommerce_form_field(
				$d['field'],
				array(
					'type'     => 'checkbox',
					'required' => true,
					'class'    => array( 'form-row-wide' ),
					// translators: %s: sözleşmeyi POPUP'ta açan bağlantı.
					'label'    => sprintf( $d['label'], $link ),
				),
				WC()->checkout()->get_value( $d['field'] )
			);
		}
		echo '</div>';

		// İçerik POPUP'ları — sözleşme metni gömülü; "oku" tıklanınca MODAL açılır (yeni sekme YOK). checkout.js açar/kapar.
		// Sayfa-yükünde session değerleriyle render edilir; modal AÇILINCA checkout.js AJAX ile CANLI yeniden doldurur.
		foreach ( $docs as $key => $d ) {
			// Sayfa yoksa/boşsa gömülü varsayılan şablona düş → modal ASLA "henüz oluşturulmadı" kalmaz.
			$content = $this->render_doc( $this->doc_raw( $d['slug'] ), array() );
			echo '<div class="vst-doc-modal" id="vst-doc-' . esc_attr( $key ) . '" hidden>';
			echo '<div class="vst-doc-backdrop" data-doc-close></div>';
			echo '<div class="vst-doc-box" role="dialog" aria-modal="true" aria-label="' . esc_attr( $d['title'] ) . '">';
			echo '<div class="vst-doc-head"><strong>' . esc_html( $d['title'] ) . '</strong><button type="button" class="vst-doc-close" data-doc-close aria-label="' . esc_attr__( 'Kapat', 'velocity-storefront' ) . '">&times;</button></div>';
			echo '<div class="vst-doc-body">' . wp_kses_post( $content ) . '</div>';
			echo '</div></div>';
		}
	}

	/** Ham sözleşme metnini (WP sayfası VEYA gömülü fallback) güvenli işle + {{degisken}}'leri doldur. */
	private function render_doc( $content, $posted = array() ) {
		// HAM içerik — `the_content` filtresini KASITLI ÇALIŞTIRMA (bayat Elementor meta'sı ele geçirip
		// düz şablon yerine kendi boş çıktısını basabiliyor). Yalnız shortcode + paragraf + {{degisken}}.
		$content = preg_replace( '#<(style|script)\b[^>]*>.*?</\1>#is', '', (string) $content ); // gömülü stil/script sızmasın
		$content = preg_replace( '#<link\b[^>]*>#i', '', (string) $content );
		$content = wpautop( (string) $content );
		if ( class_exists( 'VST_Contracts' ) ) {
			$c       = new VST_Contracts();
			$content = $c->render_with( $content, $c->cart_variables( $posted ) );
		}
		return $content;
	}

	/** Özel şablon deposu; açık sayfa bu akışta okunmaz. */
	private function doc_raw( $slug ) {
        return VST_Contract_Templates::get($slug);
	}

	/** AJAX: modal açılınca CANLI sözleşme HTML'i — checkout form'u (fatura + seçili ödeme) + sepetle render. */
	public function ajax_doc_preview() {
		check_ajax_referer( 'vst_doc_preview', 'nonce' );
		$slug    = isset( $_POST['slug'] ) ? sanitize_title( wp_unslash( $_POST['slug'] ) ) : '';
		$allowed = wp_list_pluck( ( new VST_Contracts() )->docs(), 'slug' );
		if ( '' === $slug || ! in_array( $slug, $allowed, true ) ) {
			wp_send_json_error();
		}
		$posted = array();
		if ( ! empty( $_POST['form'] ) ) {
			parse_str( (string) wp_unslash( $_POST['form'] ), $posted ); // serialize edilmiş checkout formu (billing_* + payment_method) // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- alt anahtarlar cart_variables içinde sanitize edilir.
		}
		// Sayfa yoksa gömülü varsayılan şablonla CANLI render (checkout verisiyle) → boş modal olmaz.
		wp_send_json_success( array( 'html' => wp_kses_post( $this->render_doc( $this->doc_raw( $slug ), $posted ) ) ) );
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
			// TC bireysel faturada ZORUNLU; paylaşmak istemeyen 11111111111 yazar (e-Arşiv'in kimliksiz fatura değeri,
			// sağlamadan geçmez → ayrıca kabul). Uzunluk ile sağlama hatası AYRI mesaj.
			if ( '' === $tc ) {
				wc_add_notice( __( 'TC Kimlik No zorunludur.', 'velocity-storefront' ), 'error' );
			} elseif ( 11 !== strlen( $tc ) ) {
				wc_add_notice( __( 'TC Kimlik No 11 haneli olmalıdır.', 'velocity-storefront' ), 'error' );
			} elseif ( '11111111111' !== $tc && ! $this->valid_tckn( $tc ) ) {
				wc_add_notice( __( 'Girdiğiniz TC Kimlik No geçersiz görünüyor; lütfen kontrol edin.', 'velocity-storefront' ), 'error' );
			}
		}

		if ( empty( $_POST['billing_ilce'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			wc_add_notice( __( 'Lütfen İlçe seçin.', 'velocity-storefront' ), 'error' );
		}
		// Teslimat farklı adrese ise teslimat İlçesi de zorunlu (fatura ile aynı kural).
		if ( ! empty( $_POST['ship_to_different_address'] ) && empty( $_POST['shipping_ilce'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			wc_add_notice( __( 'Lütfen teslimat adresi için İlçe seçin.', 'velocity-storefront' ), 'error' );
		}
		$phone = isset( $_POST['billing_phone'] ) ? preg_replace( '/\D/', '', (string) wp_unslash( $_POST['billing_phone'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		if ( strlen( $phone ) < 10 ) {
			wc_add_notice( __( 'Geçerli bir telefon numarası girin (en az 10 hane).', 'velocity-storefront' ), 'error' );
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
		$keys = array( 'billing_fatura_tipi', 'billing_tckn', 'billing_firma', 'billing_vergi_dairesi', 'billing_vergi_no', 'billing_ilce', 'shipping_ilce' );
		foreach ( $keys as $k ) {
			if ( isset( $_POST[ $k ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
				$order->update_meta_data( '_' . $k, sanitize_text_field( wp_unslash( $_POST[ $k ] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
			}
		}
		// Kurumsal 'Firma Ünvanı' → yerel billing_company (WC admin/e-posta/fatura + {{fatura_sirket}} sözleşme değişkeni).
		if ( isset( $_POST['billing_fatura_tipi'] ) && 'kurumsal' === sanitize_text_field( wp_unslash( $_POST['billing_fatura_tipi'] ) ) && ! empty( $_POST['billing_firma'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$order->set_billing_company( sanitize_text_field( wp_unslash( $_POST['billing_firma'] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		}
		self::mirror_tax_meta( $order );
		// İlçeyi standart WooCommerce city alanlarına da yaz: adres özeti ve sipariş ayrıntıları doğru ilçeyi gösterir.
		if ( isset( $_POST['billing_ilce'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$billing_ilce = sanitize_text_field( wp_unslash( $_POST['billing_ilce'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
			if ( '' !== $billing_ilce ) {
				$order->set_billing_city( $billing_ilce );
			}
		}
		if ( isset( $_POST['shipping_ilce'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$shipping_ilce = sanitize_text_field( wp_unslash( $_POST['shipping_ilce'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
			if ( '' !== $shipping_ilce ) {
				$order->set_shipping_city( $shipping_ilce );
			}
		}
		// "Farklı adrese gönder" seçilmediyse WooCommerce teslimatı faturadan kopyalar; ama gizli city alanında İL vardır ve
		// teslimat ilçesi formdan boş gelir → teslimatta ilçe kayboluyordu (Pivomart ödeme sayfası, 2026-10-30'dan beri).
		// Fatura ilçesi teslimata da yazılır.
		if ( empty( $_POST['ship_to_different_address'] ) && isset( $billing_ilce ) && '' !== $billing_ilce // phpcs:ignore WordPress.Security.NonceVerification
			&& ( '' !== (string) $order->get_shipping_address_1() || '' !== (string) $order->get_shipping_state() ) ) {
			$order->set_shipping_city( $billing_ilce );
			$order->update_meta_data( '_shipping_ilce', $billing_ilce );
		}
		$order->update_meta_data( '_vst_sozlesme_onay', current_time( 'mysql' ) );
	}

	/**
	 * Pazaryeri/e-fatura entegrasyonlarının okuduğu standart anahtarlar (ör. Prapazar): _billing_taxoffice = Vergi Dairesi,
	 * _billing_taxnumber = Vergi No. Türkçe anahtarlar (_billing_vergi_dairesi/_billing_vergi_no) sözleşme/ekranlar için KALIR;
	 * bunlar yalnız ek kopyadır. TCKN zaten _billing_tckn. Yalnız kurumsal siparişte yazılır (bireyselde vergi bilgisi yok).
	 */
	public static function mirror_tax_meta( $order ) {
		if ( 'kurumsal' !== $order->get_meta( '_billing_fatura_tipi' ) ) {
			return false;
		}
		$office = (string) $order->get_meta( '_billing_vergi_dairesi' );
		$number = preg_replace( '/\D/', '', (string) $order->get_meta( '_billing_vergi_no' ) );
		if ( '' === $office && '' === $number ) {
			return false;
		}
		$order->update_meta_data( '_billing_taxoffice', $office );
		$order->update_meta_data( '_billing_taxnumber', $number );
		return true;
	}

	/**
	 * Tek seferlik: güncellemeden önce verilmiş (son 90 gün, en çok 1000) kurumsal siparişlere de standart anahtarları yaz
	 * — henüz faturalanmamış siparişler entegrasyonda vergi bilgisiyle gelsin. Bayrak: vst_tax_meta_backfill.
	 */
	public function backfill_tax_meta() {
		if ( get_option( 'vst_tax_meta_backfill' ) || ! function_exists( 'wc_get_orders' ) || ! current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		update_option( 'vst_tax_meta_backfill', time(), false );
		$orders = wc_get_orders( array(
			'limit'        => 1000,
			'type'         => 'shop_order',
			'date_created' => '>' . ( time() - 90 * DAY_IN_SECONDS ),
			'meta_key'     => '_billing_fatura_tipi', // phpcs:ignore WordPress.DB.SlowDBQuery
			'meta_value'   => 'kurumsal', // phpcs:ignore WordPress.DB.SlowDBQuery
		) );
		foreach ( $orders as $order ) {
			if ( '' === (string) $order->get_meta( '_billing_taxnumber' ) && self::mirror_tax_meta( $order ) ) {
				$order->save();
			}
		}
	}

	/** WooCommerce sipariş düzenle ekranında ilçe alanını il seçimine bağlı select olarak göster. */
	public function admin_billing_fields( $fields ) {
		return $this->admin_city_field( $fields, 'billing' );
	}

	/** Teslimat ilçesi için de fatura adresiyle aynı bağlı select davranışı. */
	public function admin_shipping_fields( $fields ) {
		return $this->admin_city_field( $fields, 'shipping' );
	}

	private function admin_city_field( $fields, $address_type ) {
		if ( ! isset( $fields['city'] ) ) {
			return $fields;
		}
		$districts = array();
		foreach ( $this->provinces() as $items ) {
			foreach ( $items as $district ) {
				$districts[ $district ] = $district;
			}
		}
		$fields['city']['label']          = __( 'İlçe', 'velocity-storefront' );
		$fields['city']['type']           = 'select';
		$fields['city']['options']        = array( '' => __( 'İlçe seçin…', 'velocity-storefront' ) ) + $districts;
		$fields['city']['class']          = array( 'js_field-city', 'select', 'short' );
		$fields['city']['update_callback'] = array( $this, 'billing' === $address_type ? 'save_admin_billing_district' : 'save_admin_shipping_district' );
		$fields['city']['id']             = '_' . $address_type . '_city';
		return $fields;
	}

	/** Yönetim ekranında düzenlenen ilçeyi hem native city alanına hem checkout meta'sına kaydet. */
	public function save_admin_billing_district( $key, $value, $order ) {
		$value = sanitize_text_field( $value );
		$order->set_billing_city( $value );
		$order->update_meta_data( '_billing_ilce', $value );
	}

	public function save_admin_shipping_district( $key, $value, $order ) {
		$value = sanitize_text_field( $value );
		$order->set_shipping_city( $value );
		$order->update_meta_data( '_shipping_ilce', $value );
	}

	/** Yalnız WooCommerce sipariş düzenleme ekranlarında il/ilçe bağlı alan betiğini yükle. */
	public function admin_order_assets( $hook ) {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		$screen_id = $screen && isset( $screen->id ) ? (string) $screen->id : '';
		if ( ! in_array( $screen_id, array( 'shop_order', 'woocommerce_page_wc-orders' ), true ) ) {
			return;
		}
		$states = function_exists( 'WC' ) && WC()->countries ? WC()->countries->get_states( 'TR' ) : array();
		wp_enqueue_script( 'vst-admin-order-districts', VST_URL . 'assets/admin-order-districts.js', array(), VST_VERSION, true );
		wp_localize_script( 'vst-admin-order-districts', 'VST_ORDER_DISTRICTS', array(
			'districts'      => $this->provinces(),
			'provinceByCode' => is_array( $states ) ? $states : array(),
			'placeholder'    => __( 'İlçe seçin…', 'velocity-storefront' ),
			'savedPrefix'    => __( 'Kayıtlı değer', 'velocity-storefront' ),
		) );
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
