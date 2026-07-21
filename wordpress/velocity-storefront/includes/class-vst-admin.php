<?php
/**
 * Velocity yönetim paneli (WP admin menüsü).
 *
 * WooCommerce mağaza gerekliliklerini tek ekrandan ayarlar: adres, para birimi, vergi, kargo.
 * Ayrıca "Türkiye varsayılanları" tek-tık + provisioning (stack kur) butonu. Yazdığı değerler
 * doğrudan WooCommerce option'larına gider; SaaS da aynı ayarları REST'ten yazabilir (çift yol).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Admin
 */
class VST_Admin {

	// manage_options: her yönetici sahiptir. manage_woocommerce KULLANMA — boş sitede (WooCommerce yokken)
	// o yetki kimsede olmaz, panel gizlenir ve WooCommerce'i kuracak buton hiç görünmez (tavuk-yumurta).
	const CAP  = 'manage_options';
	const SLUG = 'velocity';

	public function hooks() {
		add_action( 'admin_menu', array( $this, 'menu' ) );
		add_action( 'admin_post_vst_save_store', array( $this, 'handle_save_store' ) );
		add_action( 'admin_post_vst_apply_tr_defaults', array( $this, 'handle_tr_defaults' ) );
		add_action( 'admin_post_vst_provision', array( $this, 'handle_provision' ) );
	}

	public function menu() {
		add_menu_page(
			'Velocity',
			'Velocity',
			self::CAP,
			self::SLUG,
			array( $this, 'render' ),
			'dashicons-store',
			56
		);
	}

	private function redirect( $args ) {
		wp_safe_redirect( add_query_arg( array_merge( array( 'page' => self::SLUG ), $args ), admin_url( 'admin.php' ) ) );
		exit;
	}

	/** Sayfa. */
	public function render() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$wc = class_exists( 'WooCommerce' );

		// Ülke "TR:34" biçiminde saklanır.
		$country_full = (string) get_option( 'woocommerce_default_country', 'TR' );
		$country      = strtok( $country_full, ':' );
		$state        = (string) strtok( ':' );

		echo '<div class="wrap"><h1>Velocity Storefront</h1>';

		if ( isset( $_GET['saved'] ) ) {
			echo '<div class="notice notice-success is-dismissible"><p>' . esc_html__( 'Ayarlar kaydedildi.', 'velocity-storefront' ) . '</p></div>';
		}
		if ( isset( $_GET['provisioned'] ) ) {
			$prov_errors = get_transient( 'vst_provision_errors' );
			delete_transient( 'vst_provision_errors' );
			// `provisioned=0` başarısızlık demektir. Transient bir kez okunup silindiği için sayfa
			// YENİLENDİĞİNDE ayrıntı kalmaz; bunu yeşil "tamamlandı" sanmayalım (sahte başarı geri gelirdi).
			$prov_failed = '0' === (string) $_GET['provisioned']; // phpcs:ignore WordPress.Security.NonceVerification
			if ( is_array( $prov_errors ) && $prov_errors ) {
				echo '<div class="notice notice-error"><p><strong>' . esc_html__( 'Stack kurulumu tamamlanamadı:', 'velocity-storefront' ) . '</strong></p><ul style="list-style:disc;margin-left:20px">';
				foreach ( $prov_errors as $e ) {
					echo '<li>' . esc_html( $e ) . '</li>';
				}
				echo '</ul></div>';
			} elseif ( $prov_failed ) {
				echo '<div class="notice notice-error"><p>' . esc_html__( 'Stack kurulumu tamamlanamadı (ayrıntılar süresi doldu). Aşağıdaki durumu kontrol edip tekrar deneyin.', 'velocity-storefront' ) . '</p></div>';
			} else {
				echo '<div class="notice notice-success is-dismissible"><p>' . esc_html__( 'Stack kurulum tamamlandı. Aşağıdaki durumu kontrol edin.', 'velocity-storefront' ) . '</p></div>';
			}
		}
		if ( ! $wc ) {
			echo '<div class="notice notice-warning"><p>' . esc_html__( 'WooCommerce aktif değil. Mağaza ayarları yazılır ama "Stack Kur" ile WooCommerce\'i kurabilirsiniz.', 'velocity-storefront' ) . '</p></div>';
		}

		// --- Mağaza ayarları formu ---
		echo '<h2>' . esc_html__( 'Mağaza Ayarları', 'velocity-storefront' ) . '</h2>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_store' );
		echo '<input type="hidden" name="action" value="vst_save_store">';
		echo '<table class="form-table" role="presentation"><tbody>';

		$this->row( __( 'Adres', 'velocity-storefront' ), 'vst_store_address', get_option( 'woocommerce_store_address', '' ) );
		$this->row( __( 'Şehir', 'velocity-storefront' ), 'vst_store_city', get_option( 'woocommerce_store_city', '' ) );
		$this->row( __( 'Posta Kodu', 'velocity-storefront' ), 'vst_store_postcode', get_option( 'woocommerce_store_postcode', '' ) );
		$this->row( __( 'Ülke Kodu', 'velocity-storefront' ), 'vst_country', $country, 'ör. TR' );
		$this->row( __( 'İl Kodu (ops.)', 'velocity-storefront' ), 'vst_state', $state, 'ör. 34' );

		// Para birimi
		echo '<tr><th>' . esc_html__( 'Para Birimi', 'velocity-storefront' ) . '</th><td>';
		printf( '<input name="vst_currency" value="%s" class="regular-text" placeholder="TRY">', esc_attr( get_option( 'woocommerce_currency', 'TRY' ) ) );
		echo ' <select name="vst_currency_pos">';
		$pos = get_option( 'woocommerce_currency_pos', 'left' );
		foreach ( array( 'left' => 'Sol (₺99)', 'right' => 'Sağ (99₺)', 'left_space' => 'Sol boşluklu', 'right_space' => 'Sağ boşluklu' ) as $k => $l ) {
			printf( '<option value="%s"%s>%s</option>', esc_attr( $k ), selected( $pos, $k, false ), esc_html( $l ) );
		}
		echo '</select></td></tr>';

		// Vergi
		echo '<tr><th>' . esc_html__( 'Vergi (KDV)', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_calc_taxes" value="yes"%s> %s</label><br>', checked( 'yes', get_option( 'woocommerce_calc_taxes' ), false ), esc_html__( 'Vergiyi etkinleştir', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_prices_include_tax" value="yes"%s> %s</label>', checked( 'yes', get_option( 'woocommerce_prices_include_tax' ), false ), esc_html__( 'Fiyatlara KDV dahil', 'velocity-storefront' ) );
		echo '</td></tr>';

		// Kargo
		echo '<tr><th>' . esc_html__( 'Kargo (Türkiye)', 'velocity-storefront' ) . '</th><td>';
		printf( '%s <input name="vst_flat_cost" value="%s" size="8"> ₺<br>', esc_html__( 'Sabit kargo ücreti:', 'velocity-storefront' ), esc_attr( get_option( 'vst_flat_cost', '' ) ) );
		printf( '%s <input name="vst_free_min" value="%s" size="8"> ₺ %s', esc_html__( 'Ücretsiz kargo eşiği:', 'velocity-storefront' ), esc_attr( get_option( 'vst_free_min', '' ) ), esc_html__( '(üzeri ücretsiz)', 'velocity-storefront' ) );
		echo '<p class="description">' . esc_html__( 'Kaydettiğinizde "Türkiye" kargo bölgesi + sabit/ücretsiz yöntemleri oluşturulur.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';

		// Sipariş kuralları (SaaS'ten site-bağımsız da beslenir; aynı option).
		$plugin = VST_Plugin::instance();
		$st     = ( $plugin && $plugin->settings ) ? $plugin->settings->all() : array( 'min_order_qty' => 1, 'min_order_amount' => 0 );
		echo '<tr><th>' . esc_html__( 'Sipariş Kuralları', 'velocity-storefront' ) . '</th><td>';
		printf( '%s <input name="vst_min_order_qty" value="%s" size="6"> %s<br>', esc_html__( 'Min. ürün adedi:', 'velocity-storefront' ), esc_attr( $st['min_order_qty'] ), esc_html__( 'adet', 'velocity-storefront' ) );
		printf( '%s <input name="vst_min_order_amount" value="%s" size="8"> ₺', esc_html__( 'Min. sepet tutarı:', 'velocity-storefront' ), esc_attr( $st['min_order_amount'] ) );
		echo '<p class="description">' . esc_html__( 'SaaS panelinden site-bağımsız beslenir; buradan yerel olarak da düzenlenebilir.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';

		// Klasik şablonları zorla (blok ürün/checkout → klasik; widget + Türk checkout çalışsın).
		echo '<tr><th>' . esc_html__( 'Şablon', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_force_classic" value="1"%s> %s</label>', checked( ! empty( $st['force_classic'] ), true, false ), esc_html__( 'Klasik WooCommerce şablonlarını zorla', 'velocity-storefront' ) );
		echo '<p class="description">' . esc_html__( 'Blok ürün/checkout şablonlarını klasiğe çevirir → adet-paketi widget\'ı ve Türk checkout her yerde çalışır. Elementor Pro şablonlarıyla uyumlu.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';

		echo '</tbody></table>';
		submit_button( __( 'Ayarları Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		// --- Türkiye varsayılanları ---
		echo '<hr><h2>' . esc_html__( 'Hızlı Kurulum', 'velocity-storefront' ) . '</h2>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-block;margin-right:12px">';
		wp_nonce_field( 'vst_apply_tr_defaults' );
		echo '<input type="hidden" name="action" value="vst_apply_tr_defaults">';
		submit_button( __( 'Türkiye Varsayılanlarını Uygula', 'velocity-storefront' ), 'secondary', 'submit', false );
		echo ' <span class="description">' . esc_html__( 'TRY · Türkiye · yalnız TR satış · KDV dahil.', 'velocity-storefront' ) . '</span>';
		echo '</form>';

		// --- Provisioning ---
		echo '<hr><h2>' . esc_html__( 'Stack Kurulumu', 'velocity-storefront' ) . '</h2>';
		echo '<p class="description">' . esc_html__( 'WooCommerce + Elementor + ProElements + SeoPress + Classic Editor + Astra kurar/etkinleştirir.', 'velocity-storefront' ) . '</p>';
		$this->render_stack_state();
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_provision' );
		echo '<input type="hidden" name="action" value="vst_provision">';
		echo '<label><input type="checkbox" name="switch_theme" value="1" checked> ' . esc_html__( 'Kurulumdan sonra temayı Astra yap', 'velocity-storefront' ) . '</label><br><br>';
		submit_button( __( 'Stack\'i Kur', 'velocity-storefront' ), 'primary', 'submit', false );
		echo ' <span class="description">' . esc_html__( 'Birkaç dakika sürebilir (indirme + kurulum).', 'velocity-storefront' ) . '</span>';
		echo '</form>';

		echo '</div>';
	}

	private function row( $label, $name, $value, $placeholder = '' ) {
		printf(
			'<tr><th><label for="%1$s">%2$s</label></th><td><input name="%1$s" id="%1$s" value="%3$s" class="regular-text" placeholder="%4$s"></td></tr>',
			esc_attr( $name ),
			esc_html( $label ),
			esc_attr( $value ),
			esc_attr( $placeholder )
		);
	}

	private function render_stack_state() {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		$items = array(
			'WooCommerce'    => class_exists( 'WooCommerce' ),
			'Elementor'      => defined( 'ELEMENTOR_VERSION' ),
			'ProElements/Pro' => defined( 'ELEMENTOR_PRO_VERSION' ),
			'SeoPress'       => defined( 'SEOPRESS_VERSION' ) || is_plugin_active( 'wp-seopress/seopress.php' ),
			'Classic Editor' => is_plugin_active( 'classic-editor/classic-editor.php' ),
		);
		// Aktif tema: sabit 'astra' kontrolü yanıltıcıydı (Velocity teması kuruluyken bile ⬜ gösteriyordu).
		$active_theme = wp_get_theme();
		$items[ sprintf( __( 'Aktif tema: %s', 'velocity-storefront' ), $active_theme->get( 'Name' ) ) ] = true;
		echo '<ul style="margin:8px 0 16px">';
		foreach ( $items as $label => $ok ) {
			printf(
				'<li>%s <strong>%s</strong></li>',
				$ok ? '✅' : '⬜',
				esc_html( $label )
			);
		}
		echo '</ul>';
	}

	/** Kaydet: mağaza/para/vergi/kargo → WooCommerce option'ları. */
	public function handle_save_store() {
		check_admin_referer( 'vst_save_store' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}

		$country = isset( $_POST['vst_country'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_POST['vst_country'] ) ) ) : 'TR';
		$state   = isset( $_POST['vst_state'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_state'] ) ) : '';
		update_option( 'woocommerce_store_address', sanitize_text_field( wp_unslash( $_POST['vst_store_address'] ?? '' ) ) );
		update_option( 'woocommerce_store_city', sanitize_text_field( wp_unslash( $_POST['vst_store_city'] ?? '' ) ) );
		update_option( 'woocommerce_store_postcode', sanitize_text_field( wp_unslash( $_POST['vst_store_postcode'] ?? '' ) ) );
		update_option( 'woocommerce_default_country', $state ? $country . ':' . $state : $country );

		$currency = isset( $_POST['vst_currency'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_POST['vst_currency'] ) ) ) : 'TRY';
		update_option( 'woocommerce_currency', $currency );
		update_option( 'woocommerce_currency_pos', sanitize_text_field( wp_unslash( $_POST['vst_currency_pos'] ?? 'left' ) ) );

		update_option( 'woocommerce_calc_taxes', isset( $_POST['vst_calc_taxes'] ) ? 'yes' : 'no' );
		update_option( 'woocommerce_prices_include_tax', isset( $_POST['vst_prices_include_tax'] ) ? 'yes' : 'no' );

		$flat = sanitize_text_field( wp_unslash( $_POST['vst_flat_cost'] ?? '' ) );
		$free = sanitize_text_field( wp_unslash( $_POST['vst_free_min'] ?? '' ) );
		update_option( 'vst_flat_cost', $flat );
		update_option( 'vst_free_min', $free );
		if ( class_exists( 'WC_Shipping_Zone' ) && ( '' !== $flat || '' !== $free ) ) {
			$this->ensure_tr_shipping( $flat, $free );
		}

		// Sipariş kuralları → VST_Settings option (SaaS ile aynı depolama).
		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$st                     = $plugin->settings->all();
			$st['min_order_qty']    = max( 1, intval( wp_unslash( $_POST['vst_min_order_qty'] ?? 1 ) ) );
			$st['min_order_amount'] = max( 0, floatval( wp_unslash( $_POST['vst_min_order_amount'] ?? 0 ) ) );
			$st['force_classic']    = ! empty( $_POST['vst_force_classic'] );
			update_option( VST_Settings::OPTION, $st, false );
			// Klasik zorlanıyorsa sepet/checkout sayfalarını da klasik shortcode yap.
			if ( $st['force_classic'] && class_exists( 'VST_Templates' ) ) {
				VST_Templates::ensure_classic_pages();
			}
		}

		$this->redirect( array( 'saved' => 1 ) );
	}

	/** Türkiye varsayılanları. */
	public function handle_tr_defaults() {
		check_admin_referer( 'vst_apply_tr_defaults' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}
		update_option( 'woocommerce_currency', 'TRY' );
		update_option( 'woocommerce_currency_pos', 'left' );
		update_option( 'woocommerce_default_country', 'TR' );
		update_option( 'woocommerce_allowed_countries', 'specific' );
		update_option( 'woocommerce_specific_allowed_countries', array( 'TR' ) );
		update_option( 'woocommerce_calc_taxes', 'yes' );
		update_option( 'woocommerce_prices_include_tax', 'yes' );
		update_option( 'woocommerce_price_num_decimals', 2 );
		$this->redirect( array( 'saved' => 1 ) );
	}

	/** Stack kur (admin butonu). */
	public function handle_provision() {
		check_admin_referer( 'vst_provision' );
		if ( ! current_user_can( 'install_plugins' ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}
		$provision = VST_Plugin::instance()->provision;
		$errors    = array();
		if ( $provision ) {
			$results = $provision->provision_all( array( 'switch_theme' => ! empty( $_POST['switch_theme'] ) ) );
			// Sonucu ATMIYORUZ: eskiden dönüş değeri okunmuyordu ve kurulum patlasa bile koşulsuz
			// yeşil "tamamlandı" bildirimi basılıyordu.
			if ( isset( $results['theme']['ok'] ) && ! $results['theme']['ok'] ) {
				$errors[] = 'Tema: ' . ( isset( $results['theme']['error'] ) ? $results['theme']['error'] : 'kurulamadı' );
			}
			foreach ( (array) $results['plugins'] as $slug => $r ) {
				if ( empty( $r['ok'] ) ) {
					$errors[] = $slug . ': ' . ( isset( $r['error'] ) ? $r['error'] : 'kurulamadı' );
				}
			}
			if ( isset( $results['proelements']['ok'] ) && ! $results['proelements']['ok'] ) {
				$errors[] = 'ProElements: ' . ( isset( $results['proelements']['error'] ) ? $results['proelements']['error'] : 'kurulamadı' );
			}
		}
		if ( $errors ) {
			set_transient( 'vst_provision_errors', $errors, 5 * MINUTE_IN_SECONDS );
		}
		$this->redirect( array( 'provisioned' => $errors ? 0 : 1 ) );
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
		// Mevcut yöntemlerin instance id'lerini yakala — VARSA güncelle, YOKSA ekle (yalnız-ekle olsaydı
		// ilk kayıttan sonra fiyat değişiklikleri sessizce yok sayılır, checkout eski ücreti keserdi).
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
