<?php
/**
 * Velocity yönetim paneli (WP admin menüsü).
 *
 * Sekmeli tek ekran: WooCommerce mağaza gereklilikleri (adres, para birimi, vergi, kargo),
 * katalog görünümü, ürün detayı içerikleri, Merchant feed ve stack kurulumu.
 * Yazdığı değerler doğrudan WooCommerce option'larına ve `vst_settings` option'ına gider;
 * SaaS da aynı ayarları REST'ten yazabilir (çift yol) — sanitizasyon iki yolda da ortaktır
 * (bkz. VST_Settings::sanitize_*).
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

	/** Sekme anahtarı => başlık (sıra bu dizideki sıradır). */
	const TABS = array(
		'general'    => 'Genel',
		'appearance' => 'Görünüm',
		'content'    => 'İçerik',
		'tools'      => 'Ürün Araçları',
		'merchant'   => 'XML Feedleri',
		'setup'      => 'Kurulum',
	);

	/** @var string add_menu_page() dönüşü — varlıkları yalnız kendi sayfamızda yüklemek için. */
	private $hook_suffix = '';

	public function hooks() {
		add_action( 'admin_menu', array( $this, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'assets' ) );
		add_action( 'admin_post_vst_save_store', array( $this, 'handle_save_store' ) );
		add_action( 'admin_post_vst_apply_tr_defaults', array( $this, 'handle_tr_defaults' ) );
		add_action( 'admin_post_vst_provision', array( $this, 'handle_provision' ) );
		add_action( 'admin_post_vst_save_appearance', array( $this, 'handle_save_appearance' ) );
		add_action( 'admin_post_vst_save_content', array( $this, 'handle_save_content' ) );
		add_action( 'admin_post_vst_save_tools', array( $this, 'handle_save_tools' ) );
		add_action( 'admin_post_vst_save_merchant', array( $this, 'handle_save_merchant' ) );
	}

	public function menu() {
		$this->hook_suffix = add_menu_page(
			'Velocity',
			'Velocity',
			self::CAP,
			self::SLUG,
			array( $this, 'render' ),
			'dashicons-store',
			56
		);
	}

	/** CSS/JS yalnız Velocity sayfasında. */
	public function assets( $hook ) {
		if ( ! $this->hook_suffix || $hook !== $this->hook_suffix ) {
			return;
		}
		wp_enqueue_style( 'vst-admin', VST_URL . 'assets/admin.css', array(), VST_VERSION );
		wp_enqueue_script( 'vst-admin', VST_URL . 'assets/admin.js', array(), VST_VERSION, true );
		// Ödeme rozeti görsel seçici — WP medya çerçevesi + basit vanilla JS (jQuery gerekmez).
		wp_enqueue_media();
		wp_add_inline_script( 'vst-admin', $this->payment_media_js() );
	}

	/** Ödeme rozeti görsel seçici JS (medya çerçevesini açar, gizli media_id + önizlemeyi günceller). */
	private function payment_media_js() {
		return <<<'JS'
(function(){
	document.addEventListener('click', function(e){
		var pick = e.target.closest ? e.target.closest('.vst-pay-pick') : null;
		if ( pick ) {
			e.preventDefault();
			var wrap = pick.closest('.vst-pay-badge');
			if ( ! wrap || typeof wp === 'undefined' || ! wp.media ) { return; }
			var frame = wp.media({ title: pick.getAttribute('data-title') || '', button: { text: pick.getAttribute('data-title') || 'Sec' }, multiple: false });
			frame.on('select', function(){
				var att = frame.state().get('selection').first().toJSON();
				var input = wrap.querySelector('.vst-pay-media-id');
				var prev  = wrap.querySelector('.vst-pay-preview');
				if ( input ) { input.value = att.id; }
				if ( prev ) {
					var url = ( att.sizes && att.sizes.thumbnail ) ? att.sizes.thumbnail.url : att.url;
					var img = document.createElement('img');
					img.src = url; img.alt = '';
					prev.innerHTML = '';
					prev.appendChild(img);
				}
			});
			frame.open();
			return;
		}
		var rem = e.target.closest ? e.target.closest('.vst-pay-remove') : null;
		if ( rem ) {
			e.preventDefault();
			var w = rem.closest('.vst-pay-badge');
			if ( w ) {
				var i = w.querySelector('.vst-pay-media-id');
				var p = w.querySelector('.vst-pay-preview');
				if ( i ) { i.value = '0'; }
				if ( p ) { p.innerHTML = ''; }
			}
		}
	});
})();
JS;
	}

	private function redirect( $args ) {
		wp_safe_redirect( add_query_arg( array_merge( array( 'page' => self::SLUG ), $args ), admin_url( 'admin.php' ) ) );
		exit;
	}

	/** Aktif sekme (?tab= yoksa "general"). */
	private function active_tab() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- yalnız görünüm seçimi.
		$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'general';
		return isset( self::TABS[ $tab ] ) ? $tab : 'general';
	}

	/** Sekme paneli aç. */
	private function panel_open( $key, $active ) {
		printf(
			'<div class="vst-panel%1$s" id="vst-panel-%2$s" data-vst-panel="%2$s"%3$s>',
			$key === $active ? ' is-active' : '',
			esc_attr( $key ),
			$key === $active ? '' : ' hidden'
		);
	}

	/** Bir ayar grubunun kart başlığı + açıklaması. */
	private function card_open( $title, $desc = '' ) {
		echo '<div class="vst-card"><div class="vst-card__head"><h2>' . esc_html( $title ) . '</h2>';
		if ( $desc ) {
			echo '<p class="vst-card__desc">' . esc_html( $desc ) . '</p>';
		}
		echo '</div><div class="vst-card__body">';
	}

	private function card_close() {
		echo '</div></div>';
	}

	/** Sayfa. */
	public function render() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$wc     = class_exists( 'WooCommerce' );
		$active = $this->active_tab();

		echo '<div class="wrap vst-wrap">';
		echo '<h1 class="vst-title">Velocity Storefront <span class="vst-version">v' . esc_html( VST_VERSION ) . '</span></h1>';
		echo '<p class="vst-lede">' . esc_html__( 'Mağazanızın kurulumunu, görünümünü ve ürün sayfası içeriklerini tek ekrandan yönetin. Buradaki ayarlar Velocity SaaS panelinden de uzaktan yazılabilir.', 'velocity-storefront' ) . '</p>';

		$this->render_notices( $wc );
		$this->render_status_cards();

		// --- Sekme çubuğu (JS varsa sayfa yenilemeden geçiş; yoksa link olarak çalışır) ---
		echo '<h2 class="nav-tab-wrapper vst-tabs">';
		foreach ( self::TABS as $key => $label ) {
			printf(
				'<a href="%s" class="nav-tab%s" data-vst-tab="%s">%s</a>',
				esc_url( add_query_arg( array( 'page' => self::SLUG, 'tab' => $key ), admin_url( 'admin.php' ) ) ),
				$key === $active ? ' nav-tab-active' : '',
				esc_attr( $key ),
				esc_html( $label )
			);
		}
		echo '</h2>';

		$this->tab_general( $active );
		$this->tab_appearance( $active );
		$this->tab_content( $active );
		$this->tab_tools( $active );
		$this->tab_merchant( $active );
		$this->tab_setup( $active );

		echo '</div>';
	}

	/** Kaydetme / provisioning bildirimleri (davranış korunuyor). */
	private function render_notices( $wc ) {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- salt okunur bildirim bayrakları.
		if ( isset( $_GET['saved'] ) ) {
			echo '<div class="notice notice-success is-dismissible"><p>' . esc_html__( 'Ayarlar kaydedildi.', 'velocity-storefront' ) . '</p></div>';
		}
		if ( isset( $_GET['provisioned'] ) ) {
			$prov_errors = get_transient( 'vst_provision_errors' );
			delete_transient( 'vst_provision_errors' );
			// `provisioned=0` başarısızlık demektir. Transient bir kez okunup silindiği için sayfa
			// YENİLENDİĞİNDE ayrıntı kalmaz; bunu yeşil "tamamlandı" sanmayalım (sahte başarı geri gelirdi).
			$prov_failed = '0' === (string) $_GET['provisioned'];
			if ( is_array( $prov_errors ) && $prov_errors ) {
				echo '<div class="notice notice-error"><p><strong>' . esc_html__( 'Altyapı kurulumu tamamlanamadı:', 'velocity-storefront' ) . '</strong></p><ul style="list-style:disc;margin-left:20px">';
				foreach ( $prov_errors as $e ) {
					echo '<li>' . esc_html( $e ) . '</li>';
				}
				echo '</ul></div>';
			} elseif ( $prov_failed ) {
				echo '<div class="notice notice-error"><p>' . esc_html__( 'Altyapı kurulumu tamamlanamadı (ayrıntılar süresi doldu). Aşağıdaki durumu kontrol edip tekrar deneyin.', 'velocity-storefront' ) . '</p></div>';
			} else {
				echo '<div class="notice notice-success is-dismissible"><p>' . esc_html__( 'Altyapı kurulumu tamamlandı. Aşağıdaki durumu kontrol edin.', 'velocity-storefront' ) . '</p></div>';
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended
		if ( ! $wc ) {
			echo '<div class="notice notice-warning"><p>' . esc_html__( 'WooCommerce aktif değil. Mağaza ayarları yazılır ama "Altyapı Kur" ile WooCommerce\'i kurabilirsiniz.', 'velocity-storefront' ) . '</p></div>';
		}
	}

	/* =====================================================================
	 * Durum kartları
	 * ================================================================== */

	/** Üstteki renkli durum ızgarası (yeşil = var, gri = yok). */
	private function render_status_cards() {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';

		$theme = wp_get_theme();
		$cards = array(
			array(
				'label' => 'WooCommerce',
				'ok'    => class_exists( 'WooCommerce' ),
				'value' => class_exists( 'WooCommerce' ) && defined( 'WC_VERSION' ) ? 'v' . WC_VERSION : '',
			),
			array(
				'label' => 'Elementor',
				'ok'    => defined( 'ELEMENTOR_VERSION' ),
				'value' => defined( 'ELEMENTOR_VERSION' ) ? 'v' . ELEMENTOR_VERSION : '',
			),
			array(
				'label' => 'ProElements / Pro',
				'ok'    => defined( 'ELEMENTOR_PRO_VERSION' ),
				'value' => defined( 'ELEMENTOR_PRO_VERSION' ) ? 'v' . ELEMENTOR_PRO_VERSION : '',
			),
			array(
				'label' => 'SeoPress',
				'ok'    => defined( 'SEOPRESS_VERSION' ) || is_plugin_active( 'wp-seopress/seopress.php' ),
				'value' => defined( 'SEOPRESS_VERSION' ) ? 'v' . SEOPRESS_VERSION : '',
			),
			array(
				'label' => __( 'Classic Editor', 'velocity-storefront' ),
				'ok'    => is_plugin_active( 'classic-editor/classic-editor.php' ),
				'value' => '',
			),
			// Aktif tema: sabit 'astra' kontrolü yanıltıcıydı (Velocity teması kuruluyken bile ⬜ gösteriyordu).
			array(
				'label' => __( 'Aktif tema', 'velocity-storefront' ),
				'ok'    => true,
				'value' => $theme->get( 'Name' ),
			),
			array(
				'label' => __( 'Eklenti sürümü', 'velocity-storefront' ),
				'ok'    => true,
				'value' => 'v' . VST_VERSION,
			),
		);

		echo '<div class="vst-status">';
		foreach ( $cards as $c ) {
			printf(
				'<div class="vst-status__card %1$s"><span class="vst-status__dot" aria-hidden="true"></span>'
				. '<span class="vst-status__label">%2$s</span><span class="vst-status__value">%3$s</span></div>',
				$c['ok'] ? 'is-ok' : 'is-off',
				esc_html( $c['label'] ),
				esc_html( '' !== $c['value'] ? $c['value'] : ( $c['ok'] ? __( 'Etkin', 'velocity-storefront' ) : __( 'Kurulu değil', 'velocity-storefront' ) ) )
			);
		}
		echo '</div>';
	}

	/* =====================================================================
	 * Sekme 1 — Genel (mağaza / para / vergi / kargo)
	 * ================================================================== */

	private function tab_general( $active ) {
		$this->panel_open( 'general', $active );

		// Ülke "TR:34" biçiminde saklanır.
		$country_full = (string) get_option( 'woocommerce_default_country', 'TR' );
		$country      = strtok( $country_full, ':' );
		$state        = (string) strtok( ':' );

		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_store' );
		echo '<input type="hidden" name="action" value="vst_save_store">';

		$this->card_open(
			__( 'Mağaza Bilgileri', 'velocity-storefront' ),
			__( 'Faturada ve kargo hesabında kullanılan mağaza adresiniz. Ülke/il kodu WooCommerce biçimindedir (ör. TR / 34).', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		$this->row( __( 'Adres', 'velocity-storefront' ), 'vst_store_address', get_option( 'woocommerce_store_address', '' ) );
		$this->row( __( 'Şehir', 'velocity-storefront' ), 'vst_store_city', get_option( 'woocommerce_store_city', '' ) );
		$this->row( __( 'Posta Kodu', 'velocity-storefront' ), 'vst_store_postcode', get_option( 'woocommerce_store_postcode', '' ) );
		$this->row( __( 'Ülke Kodu', 'velocity-storefront' ), 'vst_country', $country, 'ör. TR' );
		$this->row( __( 'İl Kodu (ops.)', 'velocity-storefront' ), 'vst_state', $state, 'ör. 34' );
		echo '</tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Para Birimi ve Vergi', 'velocity-storefront' ),
			__( 'Fiyatların hangi para biriminde ve nasıl gösterileceğini, KDV\'nin fiyata dahil olup olmadığını belirler.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Para Birimi', 'velocity-storefront' ) . '</th><td>';
		printf( '<input name="vst_currency" value="%s" class="regular-text" placeholder="TRY">', esc_attr( get_option( 'woocommerce_currency', 'TRY' ) ) );
		echo ' <select name="vst_currency_pos">';
		$pos = get_option( 'woocommerce_currency_pos', 'left' );
		foreach ( array( 'left' => 'Sol (₺99)', 'right' => 'Sağ (99₺)', 'left_space' => 'Sol boşluklu', 'right_space' => 'Sağ boşluklu' ) as $k => $l ) {
			printf( '<option value="%s"%s>%s</option>', esc_attr( $k ), selected( $pos, $k, false ), esc_html( $l ) );
		}
		echo '</select></td></tr>';

		echo '<tr><th>' . esc_html__( 'Vergi (KDV)', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_calc_taxes" value="yes"%s> %s</label><br>', checked( 'yes', get_option( 'woocommerce_calc_taxes' ), false ), esc_html__( 'Vergiyi etkinleştir', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_prices_include_tax" value="yes"%s> %s</label>', checked( 'yes', get_option( 'woocommerce_prices_include_tax' ), false ), esc_html__( 'Fiyatlara KDV dahil', 'velocity-storefront' ) );
		echo '</td></tr>';
		echo '</tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Kargo', 'velocity-storefront' ),
			__( 'Sabit kargo ücreti ve ücretsiz kargo eşiği. Kaydettiğinizde "Türkiye" kargo bölgesi ve yöntemleri otomatik oluşturulur/güncellenir.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Kargo (Türkiye)', 'velocity-storefront' ) . '</th><td>';
		printf( '%s <input name="vst_flat_cost" value="%s" size="8"> ₺<br>', esc_html__( 'Sabit kargo ücreti:', 'velocity-storefront' ), esc_attr( get_option( 'vst_flat_cost', '' ) ) );
		printf( '%s <input name="vst_free_min" value="%s" size="8"> ₺ %s', esc_html__( 'Ücretsiz kargo eşiği:', 'velocity-storefront' ), esc_attr( get_option( 'vst_free_min', '' ) ), esc_html__( '(üzeri ücretsiz)', 'velocity-storefront' ) );
		echo '<p class="description">' . esc_html__( 'Kaydettiğinizde "Türkiye" kargo bölgesi + sabit/ücretsiz yöntemleri oluşturulur.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';
		echo '</tbody></table>';
		$this->card_close();

		// Sipariş kuralları (SaaS'ten site-bağımsız da beslenir; aynı option).
		$plugin = VST_Plugin::instance();
		$st     = ( $plugin && $plugin->settings ) ? $plugin->settings->all() : array( 'min_order_qty' => 1, 'min_order_amount' => 0, 'force_classic' => true );

		$this->card_open(
			__( 'Sipariş Kuralları ve Şablon', 'velocity-storefront' ),
			__( 'Alt sipariş limitleri ve WooCommerce şablon modu. Limitler sepet/ödeme adımında zorlanır.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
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
		$this->card_close();

		submit_button( __( 'Ayarları Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		echo '</div>'; // panel
	}

	/* =====================================================================
	 * Sekme 2 — Görünüm (sütun sayıları + hizmet kartları)
	 * ================================================================== */

	private function tab_appearance( $active ) {
		$this->panel_open( 'appearance', $active );

		$plugin   = VST_Plugin::instance();
		$settings = ( $plugin && $plugin->settings ) ? $plugin->settings : null;
		$cols     = $settings ? $settings->columns() : array( 'desktop' => 4, 'tablet' => 3, 'mobile' => 2 );
		$c_width  = $settings ? (int) $settings->get( 'content_max_width' ) : 1450;
		$h_width  = $settings ? (int) $settings->get( 'header_max_width' ) : 1450;
		$per_page = $settings ? (int) $settings->get( 'shop_per_page' ) : 12;
		$services = $settings ? $settings->services() : array();
		$badges   = $settings ? $settings->payment_badges() : VST_Settings::default_payment_badges();

		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_appearance' );
		echo '<input type="hidden" name="action" value="vst_save_appearance">';

		// --- Mağaza görünümü (header/footer/sepet) TEMANIN mı EKLENTİNİN mi? ---
		$chrome_on = ! empty( ( $settings ? $settings->all() : array() )['storefront_chrome'] );
		$this->card_open(
			__( 'Mağaza Görünümü (Header / Footer / Sepet)', 'velocity-storefront' ),
			__( 'Header, footer ve sağdan açılan sepet normalde TEMANIN işidir. Eklentinin kendi hazır mağaza görünümünü yalnızca temanız bunları sağlamıyorsa (çıplak bir WooCommerce teması) açın. Velocity teması kuruluysa bu ayardan bağımsız olarak görünümü her zaman tema sağlar.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Durum', 'velocity-storefront' ) . '</th><td>';
		printf(
			'<label><input type="checkbox" name="vst_storefront_chrome" value="1"%s> %s</label>',
			checked( $chrome_on, true, false ),
			esc_html__( 'Eklentinin kendi header / footer / sepet görünümünü kullan', 'velocity-storefront' )
		);
		echo '<p class="description">' . esc_html__( 'Kapalı (önerilen): header, footer ve sepet tamamen temanıza bırakılır.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';
		echo '</tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Katalog Izgarası', 'velocity-storefront' ),
			__( 'Kategori ve arama sayfalarında bir satırda kaç ürün görüneceğini belirler. Her cihaz için 1–6 arası bir değer girin.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		$this->columns_row( __( 'Masaüstü', 'velocity-storefront' ), 'vst_columns_desktop', $cols['desktop'], __( 'Geniş ekran (≥1200px). Önerilen: 4', 'velocity-storefront' ) );
		$this->columns_row( __( 'Tablet', 'velocity-storefront' ), 'vst_columns_tablet', $cols['tablet'], __( 'Orta ekran (768–1199px). Önerilen: 3', 'velocity-storefront' ) );
		$this->columns_row( __( 'Mobil', 'velocity-storefront' ), 'vst_columns_mobile', $cols['mobile'], __( 'Dar ekran (<768px). Önerilen: 2', 'velocity-storefront' ) );
		printf(
			'<tr><th><label for="vst_shop_per_page">%1$s</label></th><td>'
			. '<input type="number" min="1" max="96" step="1" name="vst_shop_per_page" id="vst_shop_per_page" value="%2$s" class="small-text">'
			. ' <span class="description">%3$s</span></td></tr>',
			esc_html__( 'Sayfa başına ürün', 'velocity-storefront' ),
			esc_attr( $per_page ),
			esc_html__( 'Kategori/mağaza sayfasında bir sayfada gösterilecek ürün sayısı (1–96). Önerilen: 12', 'velocity-storefront' )
		);
		echo '</tbody></table>';
		$this->card_close();

		// --- Kategori sayfası filtreleri (Velocity teması ≥1.9.0, inc/filters.php) ---
		$all = $settings ? $settings->all() : array();
		$this->card_open(
			__( 'Kategori Sayfası Filtreleri', 'velocity-storefront' ),
			__( 'Kategoriler her zaman görünür. Diğer filtre grupları isteğe bağlıdır; çok ürünlü katalogda nitelik filtresi sayfayı biraz yavaşlatabilir. Kenar çubuğuna kendi widget’larınızı koyduysanız onlar gösterilir.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody><tr><th>' . esc_html__( 'Filtreler', 'velocity-storefront' ) . '</th><td>';
		$flags = array(
			'shop_ajax'         => array( __( 'Sayfa yenilenmeden filtrele / sırala / sayfala (AJAX)', 'velocity-storefront' ), true ),
			'filter_stock'      => array( __( 'Stokta olanlar · İndirimdekiler', 'velocity-storefront' ), false ),
			'filter_price'      => array( __( 'Fiyat aralığı', 'velocity-storefront' ), false ),
			'filter_attributes' => array( __( 'Nitelikler (renk, beden, model…)', 'velocity-storefront' ), false ),
		);
		foreach ( $flags as $key => $def ) {
			$on = array_key_exists( $key, $all ) ? ! empty( $all[ $key ] ) : $def[1];
			printf( '<label style="display:block;margin-bottom:6px"><input type="checkbox" name="vst_%1$s" value="1"%2$s> %3$s</label>', esc_attr( $key ), checked( $on, true, false ), esc_html( $def[0] ) );
		}
		echo '</td></tr></tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Konteyner Genişlikleri', 'velocity-storefront' ),
			__( 'Üst menü ve içerik/alt bilgi alanının maksimum genişliği (piksel). İkisi de varsayılan 1450 — eşit tutmak üst menü ile içeriği aynı hizaya getirir. 960–2200 arası bir değer girin.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';
		$this->width_row( __( 'İçerik + Alt Bilgi', 'velocity-storefront' ), 'vst_content_max_width', $c_width, __( 'Ürün/sayfa içeriği ve alt bilgi genişliği. Önerilen: 1450', 'velocity-storefront' ) );
		$this->width_row( __( 'Üst Menü', 'velocity-storefront' ), 'vst_header_max_width', $h_width, __( 'Üst menü/topbar genişliği. İçerikle eşit önerilir: 1450', 'velocity-storefront' ) );
		echo '</tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Hizmet Kartları', 'velocity-storefront' ),
			__( 'Ürün detay sayfasında fiyatın altında görünen güven/avantaj rozetleri (ör. "750 TL üzeri ücretsiz kargo") — yalnız GERÇEK koşulları yazın. Boş bıraktığınız satırlar gösterilmez; en fazla 6 kart.', 'velocity-storefront' )
		);
		echo '<div class="vst-repeater">';
		echo '<div class="vst-repeater__head"><span>' . esc_html__( 'İkon', 'velocity-storefront' ) . '</span><span>' . esc_html__( 'Başlık', 'velocity-storefront' ) . '</span><span>' . esc_html__( 'Açıklama', 'velocity-storefront' ) . '</span></div>';
		for ( $i = 0; $i < VST_Settings::MAX_SERVICES; $i++ ) {
			$row = isset( $services[ $i ] ) ? $services[ $i ] : array( 'icon' => '', 'title' => '', 'text' => '' );
			echo '<div class="vst-repeater__row">';
			printf( '<select name="vst_services[%d][icon]">', (int) $i );
			foreach ( $this->icon_labels() as $key => $label ) {
				printf(
					'<option value="%s"%s>%s</option>',
					esc_attr( $key ),
					selected( $row['icon'], $key, false ),
					esc_html( $label )
				);
			}
			echo '</select>';
			printf(
				'<input type="text" name="vst_services[%1$d][title]" value="%2$s" placeholder="%3$s">',
				(int) $i,
				esc_attr( $row['title'] ),
				esc_attr__( 'ör. 2 iş günü içinde kargoda', 'velocity-storefront' )
			);
			printf(
				'<input type="text" name="vst_services[%1$d][text]" value="%2$s" placeholder="%3$s">',
				(int) $i,
				esc_attr( $row['text'] ),
				esc_attr__( '16:00\'a kadar verilen siparişler bugün çıkar', 'velocity-storefront' )
			);
			echo '</div>';
		}
		echo '</div>';
		$this->card_close();

		// --- Ödeme rozetleri ---
		$by_key = array();
		foreach ( $badges as $b ) {
			if ( ! empty( $b['key'] ) ) {
				$by_key[ $b['key'] ] = $b;
			}
		}
		$pay_labels = $this->payment_labels();

		$this->card_open(
			__( 'Ödeme Rozetleri', 'velocity-storefront' ),
			__( 'Alt bilgi barında gösterilen ödeme yöntemi rozetleri. İstediklerinizi açın; kendi görselinizi (kart/sağlayıcı logosu) yükleyebilirsiniz. Görsel seçmezseniz marka-yaklaşık metin rozet gösterilir.', 'velocity-storefront' )
		);
		echo '<div class="vst-pay-badges">';
		foreach ( VST_Settings::PAYMENT_KEYS as $key ) {
			$b        = isset( $by_key[ $key ] ) ? $by_key[ $key ] : array( 'enabled' => false, 'media_id' => 0 );
			$enabled  = ! empty( $b['enabled'] );
			$media_id = isset( $b['media_id'] ) ? (int) $b['media_id'] : 0;
			$label    = isset( $pay_labels[ $key ] ) ? $pay_labels[ $key ] : $key;

			echo '<div class="vst-pay-badge" data-key="' . esc_attr( $key ) . '" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0;padding:6px 0;border-bottom:1px solid #f0f0f1">';
			printf(
				'<label class="vst-pay-badge__on" style="min-width:170px"><input type="checkbox" name="vst_payment_badges[%1$s][enabled]" value="1"%2$s> <strong>%3$s</strong></label>',
				esc_attr( $key ),
				checked( $enabled, true, false ),
				esc_html( $label )
			);
			echo '<span class="vst-pay-preview" style="display:inline-flex;align-items:center;min-width:48px;min-height:32px">';
			if ( $media_id > 0 ) {
				echo wp_get_attachment_image( $media_id, 'thumbnail', false, array( 'alt' => $label, 'style' => 'max-height:32px;width:auto' ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- WP çıktı kaçışlı
			}
			echo '</span>';
			printf(
				'<input type="number" class="small-text vst-pay-media-id" name="vst_payment_badges[%1$s][media_id]" value="%2$d" min="0" step="1" aria-label="%3$s">',
				esc_attr( $key ),
				$media_id,
				esc_attr__( 'Görsel kimliği (media ID)', 'velocity-storefront' )
			);
			printf(
				'<button type="button" class="button vst-pay-pick" data-title="%1$s">%2$s</button>',
				esc_attr( sprintf( /* translators: %s: rozet adı */ __( '%s görseli seç', 'velocity-storefront' ), $label ) ),
				esc_html__( 'Görsel Seç', 'velocity-storefront' )
			);
			printf(
				'<button type="button" class="button-link vst-pay-remove">%s</button>',
				esc_html__( 'Kaldır', 'velocity-storefront' )
			);
			echo '</div>';
		}
		echo '</div>';
		echo '<p class="description">' . esc_html__( 'Görsel için "Görsel Seç" ile medya kütüphanesinden seçin; boşaltmak için "Kaldır"a basın. Görsel kimliğini elle de girebilirsiniz. Görsel yoksa metin rozet gösterilir.', 'velocity-storefront' ) . '</p>';
		$this->card_close();

		submit_button( __( 'Görünümü Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		echo '</div>'; // panel
	}

	/** Ödeme rozeti anahtarı => görünen etiket (admin + footer aynı adları kullanır). */
	private function payment_labels() {
		return array(
			'paytr'      => 'PayTR',
			'iyzico'     => 'iyzico',
			'mastercard' => 'Mastercard',
			'visa'       => 'Visa',
			'amex'       => 'American Express',
			'troy'       => 'Troy',
			'paypal'     => 'PayPal',
			'stripe'     => 'Stripe',
		);
	}

	/** İkon anahtarı => Türkçe etiket. */
	private function icon_labels() {
		return array(
			'truck'   => __( 'Kamyon — kargo / teslimat', 'velocity-storefront' ),
			'box'     => __( 'Kutu — paketleme / stok', 'velocity-storefront' ),
			'refresh' => __( 'Yenile — iade / değişim', 'velocity-storefront' ),
			'shield'  => __( 'Kalkan — güvenli alışveriş', 'velocity-storefront' ),
			'card'    => __( 'Kart — ödeme / taksit', 'velocity-storefront' ),
			'headset' => __( 'Kulaklık — destek hattı', 'velocity-storefront' ),
		);
	}

	/** Sütun sayısı satırı (1–6). */
	private function columns_row( $label, $name, $value, $desc ) {
		printf(
			'<tr><th><label for="%1$s">%2$s</label></th><td>'
			. '<input type="number" min="%5$d" max="%6$d" step="1" name="%1$s" id="%1$s" value="%3$s" class="small-text">'
			. ' <span class="description">%4$s</span></td></tr>',
			esc_attr( $name ),
			esc_html( $label ),
			esc_attr( $value ),
			esc_html( $desc ),
			(int) VST_Settings::MIN_COLUMNS,
			(int) VST_Settings::MAX_COLUMNS
		);
	}

	/** Konteyner genişliği satırı (px, 960–2200). */
	private function width_row( $label, $name, $value, $desc ) {
		printf(
			'<tr><th><label for="%1$s">%2$s</label></th><td>'
			. '<input type="number" min="%5$d" max="%6$d" step="10" name="%1$s" id="%1$s" value="%3$s" class="small-text"> px'
			. ' <span class="description">%4$s</span></td></tr>',
			esc_attr( $name ),
			esc_html( $label ),
			esc_attr( $value ),
			esc_html( $desc ),
			(int) VST_Settings::MIN_WIDTH,
			(int) VST_Settings::MAX_WIDTH
		);
	}

	/* =====================================================================
	 * Sekme 3 — İçerik (prosedür sekmeleri)
	 * ================================================================== */

	private function tab_content( $active ) {
		$this->panel_open( 'content', $active );

		$plugin   = VST_Plugin::instance();
		$settings = ( $plugin && $plugin->settings ) ? $plugin->settings : null;
		$tabs     = $settings ? $settings->policy_tabs() : VST_Settings::default_policy_tabs();

		$labels = array(
			'shipping' => array(
				__( 'Kargo ve Teslimat', 'velocity-storefront' ),
				__( 'Kaç günde kargoya verildiği, hangi firmayla gönderildiği, teslimat süresi.', 'velocity-storefront' ),
			),
			'returns'  => array(
				__( 'İade ve Değişim', 'velocity-storefront' ),
				__( 'İade süresi, kimin kargo ücretini ödediği, hangi ürünlerin iade edilemediği.', 'velocity-storefront' ),
			),
			'bulk'     => array(
				__( 'Toplu Alım', 'velocity-storefront' ),
				__( 'Kurumsal/toptan alımda indirim koşulları ve iletişim yolu.', 'velocity-storefront' ),
			),
		);

		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_content' );
		echo '<input type="hidden" name="action" value="vst_save_content">';

		$this->card_open(
			__( 'Prosedür Sekmeleri', 'velocity-storefront' ),
			__( 'Ürün detay sayfasının altındaki sekmelerde gösterilir. Her sekmenin başlığını değiştirebilir, içeriğine temel HTML (paragraf, liste, kalın) yazabilirsiniz. Boş içerikli sekme gösterilmez.', 'velocity-storefront' )
		);

		foreach ( VST_Settings::POLICY_KEYS as $key ) {
			$title   = isset( $tabs[ $key ]['title'] ) ? $tabs[ $key ]['title'] : '';
			$content = isset( $tabs[ $key ]['content'] ) ? $tabs[ $key ]['content'] : '';
			echo '<div class="vst-policy">';
			echo '<h3>' . esc_html( $labels[ $key ][0] ) . '</h3>';
			echo '<p class="description">' . esc_html( $labels[ $key ][1] ) . '</p>';
			printf(
				'<p><label for="vst_policy_%1$s_title">%2$s</label><br>'
				. '<input type="text" id="vst_policy_%1$s_title" name="vst_policy_tabs[%1$s][title]" value="%3$s" class="regular-text"></p>',
				esc_attr( $key ),
				esc_html__( 'Sekme başlığı', 'velocity-storefront' ),
				esc_attr( $title )
			);
			printf(
				'<p><label for="vst_policy_%1$s_content">%2$s</label><br>'
				. '<textarea id="vst_policy_%1$s_content" name="vst_policy_tabs[%1$s][content]" rows="6" class="large-text code">%3$s</textarea></p>',
				esc_attr( $key ),
				esc_html__( 'İçerik', 'velocity-storefront' ),
				esc_textarea( $content )
			);
			echo '</div>';
		}

		$this->card_close();

		submit_button( __( 'İçeriği Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		echo '</div>'; // panel
	}

	/* =====================================================================
	 * Sekme — Ürün Araçları (tema-bağımsız widget'lar + kopyalanabilir kısa kodlar)
	 * ================================================================== */

	private function tab_tools( $active ) {
		$this->panel_open( 'tools', $active );

		$plugin   = VST_Plugin::instance();
		$settings = ( $plugin && $plugin->settings ) ? $plugin->settings : null;
		$st       = $settings ? $settings->all() : array();

		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_tools' );
		echo '<input type="hidden" name="action" value="vst_save_tools">';

		/* --- Ürünü Yapay Zekâya Sor --- */
		$ai       = ( isset( $st['ask_ai'] ) && is_array( $st['ask_ai'] ) ) ? $st['ask_ai'] : array();
		$ai_on    = ! isset( $ai['enabled'] ) || ! empty( $ai['enabled'] );
		$ai_auto  = ! isset( $ai['auto'] ) || ! empty( $ai['auto'] );
		$ai_head  = isset( $ai['heading'] ) ? (string) $ai['heading'] : '';
		$ai_tpl   = ( isset( $ai['prompt'] ) && '' !== trim( (string) $ai['prompt'] ) ) ? (string) $ai['prompt'] : VST_Ask_AI::DEFAULT_PROMPT;
		$ai_tool  = ( isset( $ai['tools'] ) && is_array( $ai['tools'] ) && $ai['tools'] ) ? $ai['tools'] : array( 'chatgpt', 'claude', 'perplexity', 'gemini' );
		$tool_lbl = array( 'chatgpt' => 'ChatGPT', 'claude' => 'Claude', 'perplexity' => 'Perplexity', 'gemini' => 'Gemini' );

		$this->card_open(
			__( 'Ürünü Yapay Zekâya Sor', 'velocity-storefront' ),
			__( 'Ürün sayfasına ChatGPT / Claude / Perplexity / Gemini logolu butonlar ekler; müşteri tek tıkla ürünü yapay zekâya sorabilir. Tema-bağımsız; istediğiniz yere kısa kodu da koyabilirsiniz.', 'velocity-storefront' )
		);
		$this->shortcode_row( '[velocity_ask_ai]', __( 'Belirli bir ürün için:', 'velocity-storefront' ) . ' <code>[velocity_ask_ai id="123"]</code>' );
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Durum', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_ai_enabled" value="1"%s> %s</label><br>', checked( $ai_on, true, false ), esc_html__( 'Özelliği etkinleştir', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_ai_auto" value="1"%s> %s</label>', checked( $ai_auto, true, false ), esc_html__( 'Ürün sayfasına otomatik ekle', 'velocity-storefront' ) );
		echo '<p class="description">' . esc_html__( 'Otomatik ekleme kapalıyken yalnız kısa kodu koyduğunuz yerde görünür.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';
		printf(
			'<tr><th><label for="vst_ai_heading">%s</label></th><td><input type="text" id="vst_ai_heading" name="vst_ai_heading" value="%s" class="regular-text" placeholder="%s"></td></tr>',
			esc_html__( 'Başlık', 'velocity-storefront' ), esc_attr( $ai_head ), esc_attr__( 'Bu ürünü yapay zekâya sor', 'velocity-storefront' )
		);
		echo '<tr><th><label for="vst_ai_prompt">' . esc_html__( 'İletilecek metin (prompt)', 'velocity-storefront' ) . '</label></th><td>';
		echo '<label><input type="checkbox" name="vst_ai_reset_default" value="1"> ' . esc_html__( 'Mağaza odaklı varsayılan şablona geç', 'velocity-storefront' ) . '</label>';
		printf( '<textarea id="vst_ai_prompt" name="vst_ai_prompt" rows="4" class="large-text code">%s</textarea>', esc_textarea( $ai_tpl ) );
		echo '<p class="description">' . wp_kses(
			__( 'Yer tutucular otomatik doldurulur: <code>{ad}</code> ürün adı, <code>{fiyat}</code> fiyat, <code>{url}</code> bağlantı, <code>{sku}</code> stok kodu, <code>{aciklama}</code> kısa açıklama, <code>{site}</code> mağaza adı.', 'velocity-storefront' ),
			array( 'code' => array() )
		) . '</p></td></tr>';
		echo '<tr><th>' . esc_html__( 'Gösterilecek araçlar', 'velocity-storefront' ) . '</th><td>';
		foreach ( $tool_lbl as $key => $lbl ) {
			printf(
				'<label style="margin-right:14px"><input type="checkbox" name="vst_ai_tools[]" value="%s"%s> %s</label>',
				esc_attr( $key ), checked( in_array( $key, $ai_tool, true ), true, false ), esc_html( $lbl )
			);
		}
		echo '</td></tr></tbody></table>';
		$this->card_close();

		/* --- Tahmini Teslimat Süresi --- */
		$dl      = ( isset( $st['delivery'] ) && is_array( $st['delivery'] ) ) ? $st['delivery'] : array();
		$dl_on   = ! isset( $dl['enabled'] ) || ! empty( $dl['enabled'] );
		$dl_auto = ! isset( $dl['auto'] ) || ! empty( $dl['auto'] );
		$dl_tpl  = ( isset( $dl['template'] ) && '' !== trim( (string) $dl['template'] ) ) ? (string) $dl['template'] : VST_Delivery::DEFAULT_TEMPLATE;
		$dl_fb   = isset( $dl['fallback'] ) ? (int) $dl['fallback'] : 0;

		$this->card_open(
			__( 'Tahmini Teslimat Süresi', 'velocity-storefront' ),
			__( 'Ürün sayfasında tahmini teslimat süresini gösterir. Gün sayısı ürünün teslimat verisinden (pivoxml yayınıyla gelir) okunur; yoksa aşağıdaki "yedek gün" kullanılır.', 'velocity-storefront' )
		);
		$this->shortcode_row( '[velocity_teslimat]', __( 'Belirli bir ürün için:', 'velocity-storefront' ) . ' <code>[velocity_teslimat id="123"]</code>' );
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Durum', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_dl_enabled" value="1"%s> %s</label><br>', checked( $dl_on, true, false ), esc_html__( 'Özelliği etkinleştir', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_dl_auto" value="1"%s> %s</label>', checked( $dl_auto, true, false ), esc_html__( 'Ürün sayfasına otomatik ekle', 'velocity-storefront' ) );
		echo '</td></tr>';
		echo '<tr><th><label for="vst_dl_template">' . esc_html__( 'Metin şablonu', 'velocity-storefront' ) . '</label></th><td>';
		printf( '<input type="text" id="vst_dl_template" name="vst_dl_template" value="%s" class="large-text">', esc_attr( $dl_tpl ) );
		echo '<p class="description">' . wp_kses( __( '<code>{gun}</code> yerine tahmini gün sayısı yazılır. Örn: <code>Tahmini teslimat: {gun} iş günü içinde kargoda</code>.', 'velocity-storefront' ), array( 'code' => array() ) ) . '</p></td></tr>';
		printf(
			'<tr><th><label for="vst_dl_fallback">%s</label></th><td><input type="number" min="0" max="60" step="1" id="vst_dl_fallback" name="vst_dl_fallback" value="%s" class="small-text"> <span class="description">%s</span></td></tr>',
			esc_html__( 'Yedek gün', 'velocity-storefront' ), esc_attr( (string) $dl_fb ), esc_html__( 'Ürünün kendi teslimat günü yoksa kullanılır. 0 = gösterme.', 'velocity-storefront' )
		);
		echo '</tbody></table>';
		$this->card_close();

		/* --- Yetkili Satıcı --- */
		$as       = ( isset( $st['authorized_seller'] ) && is_array( $st['authorized_seller'] ) ) ? $st['authorized_seller'] : array();
		$as_on    = ! isset( $as['enabled'] ) || ! empty( $as['enabled'] );
		$as_auto  = ! isset( $as['auto'] ) || ! empty( $as['auto'] );
		$as_doc   = ! isset( $as['show_doc'] ) || ! empty( $as['show_doc'] );
		$as_head  = isset( $as['heading'] ) ? (string) $as['heading'] : '';
		$as_lbl   = isset( $as['doc_label'] ) ? (string) $as['doc_label'] : '';
		$as_list  = ( isset( $st['authorized_sellers'] ) && is_array( $st['authorized_sellers'] ) ) ? $st['authorized_sellers'] : array();

		$this->card_open(
			__( 'Yetkili Satıcı', 'velocity-storefront' ),
			__( 'Yetkili olduğunuz markaların ürün sayfasında "Yetkili Satıcı" kartı gösterir; belge yüklüyse tıklandığında popup\'ta görüntülenir. Markalar ve belgeler pivoxml (Araçlar → Yetkili Satıcı) panelinden yönetilir; burada yalnız bu sitedeki görünüm ayarlanır.', 'velocity-storefront' )
		);
		$this->shortcode_row( '[velocity_yetkili_satici]', __( 'Belirli bir ürün için:', 'velocity-storefront' ) . ' <code>[velocity_yetkili_satici id="123"]</code>' );
		echo '<table class="form-table" role="presentation"><tbody>';
		echo '<tr><th>' . esc_html__( 'Durum', 'velocity-storefront' ) . '</th><td>';
		printf( '<label><input type="checkbox" name="vst_as_enabled" value="1"%s> %s</label><br>', checked( $as_on, true, false ), esc_html__( 'Özelliği etkinleştir', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_as_auto" value="1"%s> %s</label><br>', checked( $as_auto, true, false ), esc_html__( 'Ürün sayfasına otomatik ekle', 'velocity-storefront' ) );
		printf( '<label><input type="checkbox" name="vst_as_showdoc" value="1"%s> %s</label>', checked( $as_doc, true, false ), esc_html__( 'Belgeyi popup\'ta göster (yüklüyse)', 'velocity-storefront' ) );
		echo '<p class="description">' . esc_html__( 'Otomatik ekleme kapalıyken yalnız kısa kodu koyduğunuz yerde görünür.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';
		printf(
			'<tr><th><label for="vst_as_heading">%s</label></th><td><input type="text" id="vst_as_heading" name="vst_as_heading" value="%s" class="regular-text" placeholder="%s"></td></tr>',
			esc_html__( 'Başlık', 'velocity-storefront' ), esc_attr( $as_head ), esc_attr__( 'Yetkili Satıcı', 'velocity-storefront' )
		);
		printf(
			'<tr><th><label for="vst_as_doclabel">%s</label></th><td><input type="text" id="vst_as_doclabel" name="vst_as_doclabel" value="%s" class="regular-text" placeholder="%s"></td></tr>',
			esc_html__( 'Belge bağlantı metni', 'velocity-storefront' ), esc_attr( $as_lbl ), esc_attr__( 'Yetki belgesini görüntüle', 'velocity-storefront' )
		);
		echo '<tr><th>' . esc_html__( 'Yetkili markalar', 'velocity-storefront' ) . '</th><td>';
		$names = array();
		foreach ( $as_list as $r ) {
			if ( is_array( $r ) && ! empty( $r['enabled'] ) && ! empty( $r['brand'] ) ) {
				$names[] = (string) $r['brand'];
			}
		}
		if ( $names ) {
			echo '<p style="margin:0 0 4px">' . esc_html( implode( ', ', $names ) ) . '</p>';
		} else {
			echo '<p class="description" style="margin:0 0 4px">' . esc_html__( 'Henüz aktif marka yok — pivoxml Araçlar → Yetkili Satıcı\'dan ekleyip "Sitelere Gönder" deyin.', 'velocity-storefront' ) . '</p>';
		}
		echo '<p class="description">' . esc_html__( 'Bu liste pivoxml\'den gelir (salt-okunur).', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';
		echo '</tbody></table>';
		$this->card_close();

		submit_button( __( 'Araçları Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		echo '<script>document.addEventListener("click",function(e){var b=e.target.closest(".vst-sc-copy");if(!b)return;var sc=b.getAttribute("data-sc")||"";try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(sc);}}catch(x){}var t=b.textContent;b.textContent="' . esc_js( __( 'Kopyalandı', 'velocity-storefront' ) ) . '";setTimeout(function(){b.textContent=t;},1500);});</script>';

		echo '</div>'; // panel
	}

	/** Kopyalanabilir kısa kod satırı: readonly input + "Kopyala" butonu (+ opsiyonel ipucu). */
	private function shortcode_row( $code, $hint = '' ) {
		echo '<p style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px">';
		printf( '<input type="text" readonly value="%s" class="regular-text code" onclick="this.select()" style="max-width:280px">', esc_attr( $code ) );
		printf( '<button type="button" class="button vst-sc-copy" data-sc="%s">%s</button>', esc_attr( $code ), esc_html__( 'Kopyala', 'velocity-storefront' ) );
		if ( $hint ) {
			echo '<span class="description">' . wp_kses( $hint, array( 'code' => array() ) ) . '</span>';
		}
		echo '</p>';
	}

	/* =====================================================================
	 * Sekme 4 — Merchant feed
	 * ================================================================== */

	private function tab_merchant( $active ) {
		$this->panel_open( 'merchant', $active );

		$plugin = VST_Plugin::instance();
		$st     = ( $plugin && $plugin->settings ) ? $plugin->settings->all() : array();
		// Checkbox GERÇEK etkin durumu yansıtsın (VST_Merchant::config varsayılanı AÇIK). Eskiden all()'ın false
		// varsayılanı okunuyordu → kutu boş görünüp kaydedilince feed KAPANIYOR ve adres 404 dönüyordu.
		$on     = ( $plugin && ! empty( $plugin->merchant ) && method_exists( $plugin->merchant, 'config' ) )
			? (bool) ( $plugin->merchant->config()['enabled'] ?? true )
			: ( ! isset( $st['merchant_enabled'] ) || ! empty( $st['merchant_enabled'] ) );
		$gcat   = isset( $st['merchant_google_category'] ) ? (string) $st['merchant_google_category'] : '';
		$brand  = isset( $st['merchant_brand_fallback'] ) ? (string) $st['merchant_brand_fallback'] : '';

		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_save_merchant' );
		echo '<input type="hidden" name="action" value="vst_save_merchant">';

		$this->card_open(
			__( 'XML Ürün Akışları (Google Merchant + Akakçe)', 'velocity-storefront' ),
			__( 'Ürünlerinizi Google Alışveriş ve Akakçe\'ye gönderen XML akışları. Feed CANLIDIR: adres her açıldığında güncel ürünlerle üretilir — ayrı "yenile" gerekmez. Akakçe kargo bedeli mağazanızın ücretsiz-kargo eşiği + sabit kargo ayarından türetilir. Aşağıdaki alanlar, üründe karşılığı boş olduğunda kullanılacak varsayılanlardır.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';

		echo '<tr><th>' . esc_html__( 'Besleme', 'velocity-storefront' ) . '</th><td>';
		printf(
			'<label><input type="checkbox" name="vst_merchant_enabled" value="1"%s> %s</label>',
			checked( $on, true, false ),
			esc_html__( 'Merchant ürün akışını etkinleştir', 'velocity-storefront' )
		);
		echo '<p class="description">' . esc_html__( 'Kapalıyken akış adresi yayınlanmaz.', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';

		printf(
			'<tr><th><label for="vst_merchant_google_category">%s</label></th><td>'
			. '<input type="text" id="vst_merchant_google_category" name="vst_merchant_google_category" value="%s" class="regular-text" placeholder="%s">'
			. '<p class="description">%s</p></td></tr>',
			esc_html__( 'Varsayılan Google kategorisi', 'velocity-storefront' ),
			esc_attr( $gcat ),
			esc_attr__( 'ör. 469 veya Ev & Bahçe > Mutfak', 'velocity-storefront' ),
			esc_html__( 'Google ürün taksonomisindeki kategori kimliği ya da tam yolu. Ürününde ayrıca belirtilmemişse bu kullanılır.', 'velocity-storefront' )
		);

		printf(
			'<tr><th><label for="vst_merchant_brand_fallback">%s</label></th><td>'
			. '<input type="text" id="vst_merchant_brand_fallback" name="vst_merchant_brand_fallback" value="%s" class="regular-text" placeholder="%s">'
			. '<p class="description">%s</p></td></tr>',
			esc_html__( 'Yedek marka', 'velocity-storefront' ),
			esc_attr( $brand ),
			esc_attr( get_bloginfo( 'name' ) ),
			esc_html__( 'Markası girilmemiş ürünler akışta bu marka ile gönderilir — Google marka alanını zorunlu tutar.', 'velocity-storefront' )
		);

		echo '</tbody></table>';
		$this->card_close();

		/* --- Yenileme zamanlaması (canlı / zamanlı önbellek) --- */
		$cfg_m      = ( $plugin && ! empty( $plugin->merchant ) && method_exists( $plugin->merchant, 'config' ) )
			? $plugin->merchant->config() : array();
		$cache_mode = ( isset( $cfg_m['cache_mode'] ) && 'scheduled' === $cfg_m['cache_mode'] ) ? 'scheduled' : 'live';
		$cron_hour  = isset( $cfg_m['cron_hour'] ) ? max( 0, min( 23, (int) $cfg_m['cron_hour'] ) ) : 3;
		$built      = (int) get_option( 'vst_merchant_built', 0 );

		$this->card_open(
			__( 'Yenileme Zamanlaması', 'velocity-storefront' ),
			__( 'Feed varsayılan olarak CANLIDIR — adres her açıldığında güncel ürünlerle üretilir. Çok büyük kataloglarda bu üretim ağır olabilir; "Zamanlı" modda feed günde bir kez belirlediğiniz saatte üretilip dosyaya yazılır ve sonraki isteklere anında bu dosya sunulur.', 'velocity-storefront' )
		);
		echo '<table class="form-table" role="presentation"><tbody>';

		echo '<tr><th>' . esc_html__( 'Yenileme modu', 'velocity-storefront' ) . '</th><td>';
		printf(
			'<label style="display:block;margin-bottom:6px"><input type="radio" name="vst_merchant_cache_mode" value="live"%s> <strong>%s</strong> — %s</label>',
			checked( $cache_mode, 'live', false ),
			esc_html__( 'Canlı', 'velocity-storefront' ),
			esc_html__( 'her istekte güncel üretilir (varsayılan, her zaman en taze).', 'velocity-storefront' )
		);
		printf(
			'<label style="display:block"><input type="radio" name="vst_merchant_cache_mode" value="scheduled"%s> <strong>%s</strong> — %s</label>',
			checked( $cache_mode, 'scheduled', false ),
			esc_html__( 'Zamanlı', 'velocity-storefront' ),
			esc_html__( 'günde bir belirli saatte üretilir, aradaki isteklere dosyadan hızlı yanıt verilir.', 'velocity-storefront' )
		);
		echo '</td></tr>';

		echo '<tr><th><label for="vst_merchant_cron_hour">' . esc_html__( 'Üretim saati', 'velocity-storefront' ) . '</label></th><td>';
		echo '<select id="vst_merchant_cron_hour" name="vst_merchant_cron_hour">';
		for ( $h = 0; $h < 24; $h++ ) {
			printf(
				'<option value="%1$d"%2$s>%3$02d:00</option>',
				$h,
				selected( $cron_hour, $h, false ),
				$h
			);
		}
		echo '</select>';
		echo '<p class="description">' . esc_html__( 'Yalnızca "Zamanlı" modda kullanılır. Sitenizin saat dilimine göredir. (WP-Cron trafikle tetiklenir; saat yaklaşık olabilir.)', 'velocity-storefront' ) . '</p>';
		echo '</td></tr>';

		echo '<tr><th>' . esc_html__( 'Son üretim', 'velocity-storefront' ) . '</th><td>';
		if ( $built > 0 ) {
			echo '<code>' . esc_html( wp_date( 'd.m.Y H:i', $built ) ) . '</code>';
		} else {
			echo '<span class="description">' . esc_html__( 'Henüz zamanlı üretim yapılmadı.', 'velocity-storefront' ) . '</span>';
		}
		echo '<p style="margin-top:8px"><label><input type="checkbox" name="vst_merchant_rebuild_now" value="1"> ' . esc_html__( 'Kaydederken feed\'i şimdi yeniden üret', 'velocity-storefront' ) . '</label></p>';
		echo '</td></tr>';

		echo '</tbody></table>';
		$this->card_close();

		$this->card_open(
			__( 'Feed Adresleri', 'velocity-storefront' ),
			__( 'Google Merchant Center ve Akakçe\'ye ekleyeceğiniz adresler. Adres gizli bir anahtar içerir; herkese açık paylaşmayın.', 'velocity-storefront' )
		);
		// Adresin TEK doğru kaynağı Merchant modülüdür (token'ı da o üretir).
		$plugin   = VST_Plugin::instance();
		$mrc      = ( $plugin && ! empty( $plugin->merchant ) ) ? $plugin->merchant : null;
		$feeds    = array();
		if ( $mrc && method_exists( $mrc, 'feed_url' ) ) {
			$feeds[] = array( __( 'Google Merchant', 'velocity-storefront' ), (string) $mrc->feed_url() );
		}
		if ( $mrc && method_exists( $mrc, 'akakce_feed_url' ) ) {
			$feeds[] = array( __( 'Akakçe', 'velocity-storefront' ), (string) $mrc->akakce_feed_url() );
		}
		if ( $feeds ) {
			foreach ( $feeds as $f ) {
				if ( '' === $f[1] ) {
					continue;
				}
				echo '<p style="margin:0 0 4px"><strong>' . esc_html( $f[0] ) . '</strong></p>';
				printf(
					'<p style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:0"><input type="text" class="large-text code" readonly onfocus="this.select()" value="%1$s" style="flex:1;min-width:280px">'
					. '<a class="button" href="%1$s" target="_blank" rel="noopener">%2$s</a></p>',
					esc_attr( $f[1] ),
					esc_html__( 'Feed\'i Görüntüle', 'velocity-storefront' )
				);
			}
			if ( ! $on ) {
				echo '<p class="description" style="color:#b32d2e">' . esc_html__( 'Uyarı: Besleme KAPALI — bu adresler şu an 404 döner. Yukarıdan "etkinleştir"i işaretleyip kaydedin.', 'velocity-storefront' ) . '</p>';
			}
		} else {
			echo '<p class="vst-empty">' . esc_html__( 'Akış anahtarı henüz yok — Velocity SaaS panelinden üretilecek.', 'velocity-storefront' ) . '</p>';
		}
		$this->card_close();

		submit_button( __( 'XML Feed Ayarlarını Kaydet', 'velocity-storefront' ) );
		echo '</form>';

		echo '</div>'; // panel
	}

	/* =====================================================================
	 * Sekme 5 — Kurulum (TR varsayılanları + stack)
	 * ================================================================== */

	private function tab_setup( $active ) {
		$this->panel_open( 'setup', $active );

		$this->card_open(
			__( 'Hızlı Kurulum', 'velocity-storefront' ),
			__( 'Türkiye\'ye satış yapan bir mağaza için para birimi, ülke ve KDV ayarlarını tek tıkla uygular.', 'velocity-storefront' )
		);
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_apply_tr_defaults' );
		echo '<input type="hidden" name="action" value="vst_apply_tr_defaults">';
		submit_button( __( 'Türkiye Varsayılanlarını Uygula', 'velocity-storefront' ), 'secondary', 'submit', false );
		echo ' <span class="description">' . esc_html__( 'TRY · Türkiye · yalnız TR satış · KDV dahil.', 'velocity-storefront' ) . '</span>';
		echo '</form>';
		$this->card_close();

		$this->card_open(
			__( 'Altyapı Kurulumu', 'velocity-storefront' ),
			__( 'Mağazanın çalışması için gereken eklentileri kurar ve etkinleştirir. Yukarıdaki durum kartlarında eksik görünenler tamamlanır.', 'velocity-storefront' )
		);
		echo '<p class="description">' . esc_html__( 'WooCommerce + Elementor + ProElements + SeoPress + Classic Editor + Astra kurar/etkinleştirir.', 'velocity-storefront' ) . '</p>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'vst_provision' );
		echo '<input type="hidden" name="action" value="vst_provision">';
		echo '<p><label><input type="checkbox" name="switch_theme" value="1" checked> ' . esc_html__( 'Kurulumdan sonra temayı Astra yap', 'velocity-storefront' ) . '</label></p>';
		submit_button( __( 'Altyapıyı Kur', 'velocity-storefront' ), 'primary', 'submit', false );
		echo ' <span class="description">' . esc_html__( 'Birkaç dakika sürebilir (indirme + kurulum).', 'velocity-storefront' ) . '</span>';
		echo '</form>';
		$this->card_close();

		echo '</div>'; // panel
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

	/* =====================================================================
	 * Kaydetme işleyicileri
	 * ================================================================== */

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

		$this->redirect( array( 'saved' => 1, 'tab' => 'general' ) );
	}

	/** Kaydet: katalog sütunları + hizmet kartları. */
	public function handle_save_appearance() {
		check_admin_referer( 'vst_save_appearance' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}

		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$st = $plugin->settings->all();

			// Eklenti mağaza görünümü (header/footer/sepet) — varsayılan KAPALI; işaretliyse eklenti kendi chrome'unu basar.
			$st['storefront_chrome'] = isset( $_POST['vst_storefront_chrome'] );

			$st['columns_desktop'] = VST_Settings::sanitize_columns( wp_unslash( $_POST['vst_columns_desktop'] ?? 4 ), 4 );
			$st['columns_tablet']  = VST_Settings::sanitize_columns( wp_unslash( $_POST['vst_columns_tablet'] ?? 3 ), 3 );
			$st['columns_mobile']  = VST_Settings::sanitize_columns( wp_unslash( $_POST['vst_columns_mobile'] ?? 2 ), 2 );
			$st['shop_per_page']   = max( 1, min( 96, (int) wp_unslash( $_POST['vst_shop_per_page'] ?? 12 ) ) );
			foreach ( array( 'shop_ajax', 'filter_stock', 'filter_price', 'filter_attributes' ) as $fk ) {
				$st[ $fk ] = isset( $_POST[ 'vst_' . $fk ] );
			}

			$st['content_max_width'] = VST_Settings::sanitize_px( wp_unslash( $_POST['vst_content_max_width'] ?? 1450 ), 1450 );
			$st['header_max_width']  = VST_Settings::sanitize_px( wp_unslash( $_POST['vst_header_max_width'] ?? 1450 ), 1450 );

			// Ham dizi doğrudan sanitizasyona gider; boş satırlar orada elenir.
			$raw            = isset( $_POST['vst_services'] ) ? wp_unslash( $_POST['vst_services'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- sanitize_services içinde alan alan temizleniyor.
			$st['services'] = VST_Settings::sanitize_services( $raw );

			// Ödeme rozetleri — ham dizi sanitize_payment_badges içinde beyaz-liste/absint ile temizlenir.
			$raw_badges           = isset( $_POST['vst_payment_badges'] ) ? wp_unslash( $_POST['vst_payment_badges'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- sanitize_payment_badges içinde temizleniyor.
			$st['payment_badges'] = VST_Settings::sanitize_payment_badges( $raw_badges );

			update_option( VST_Settings::OPTION, $st, false );
			if ( class_exists( 'VST_Cache' ) ) {
				VST_Cache::purge_all();
			}
		}

		$this->redirect( array( 'saved' => 1, 'tab' => 'appearance' ) );
	}

	/** Kaydet: prosedür sekmeleri. */
	public function handle_save_content() {
		check_admin_referer( 'vst_save_content' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}

		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$st  = $plugin->settings->all();
			$raw = isset( $_POST['vst_policy_tabs'] ) ? wp_unslash( $_POST['vst_policy_tabs'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- sanitize_policy_tabs içinde başlık/içerik temizleniyor.

			$st['policy_tabs'] = VST_Settings::sanitize_policy_tabs( $raw, isset( $st['policy_tabs'] ) ? $st['policy_tabs'] : array() );

			update_option( VST_Settings::OPTION, $st, false );
			if ( class_exists( 'VST_Cache' ) ) {
				VST_Cache::purge_all();
			}
		}

		$this->redirect( array( 'saved' => 1, 'tab' => 'content' ) );
	}

	/** Kaydet: Ürün Araçları (Ask-AI + Tahmini Teslimat) → VST_Settings option. */
	public function handle_save_tools() {
		check_admin_referer( 'vst_save_tools' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}
		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$st = $plugin->settings->all();

			$tools_in = isset( $_POST['vst_ai_tools'] ) && is_array( $_POST['vst_ai_tools'] ) ? array_map( 'sanitize_key', wp_unslash( $_POST['vst_ai_tools'] ) ) : array();
			$tools_ok = array_values( array_intersect( array( 'chatgpt', 'claude', 'perplexity', 'gemini' ), $tools_in ) );
			$st['ask_ai'] = array(
				'enabled' => isset( $_POST['vst_ai_enabled'] ),
				'auto'    => isset( $_POST['vst_ai_auto'] ),
				'heading' => isset( $_POST['vst_ai_heading'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_ai_heading'] ) ) : '',
				'prompt'  => isset( $_POST['vst_ai_reset_default'] ) ? VST_Ask_AI::DEFAULT_PROMPT : ( isset( $_POST['vst_ai_prompt'] ) ? sanitize_textarea_field( wp_unslash( $_POST['vst_ai_prompt'] ) ) : '' ),
				'tools'   => $tools_ok ? $tools_ok : array( 'chatgpt', 'claude', 'perplexity', 'gemini' ),
			);

			$st['delivery'] = array(
				'enabled'  => isset( $_POST['vst_dl_enabled'] ),
				'auto'     => isset( $_POST['vst_dl_auto'] ),
				'template' => isset( $_POST['vst_dl_template'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_dl_template'] ) ) : '',
				'fallback' => isset( $_POST['vst_dl_fallback'] ) ? max( 0, min( 60, (int) wp_unslash( $_POST['vst_dl_fallback'] ) ) ) : 0,
			);

			// Yetkili Satıcı kartı görünümü (marka listesi pivoxml'den gelir; DOKUNULMAZ).
			$st['authorized_seller'] = array(
				'enabled'   => isset( $_POST['vst_as_enabled'] ),
				'auto'      => isset( $_POST['vst_as_auto'] ),
				'show_doc'  => isset( $_POST['vst_as_showdoc'] ),
				'heading'   => isset( $_POST['vst_as_heading'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_as_heading'] ) ) : '',
				'doc_label' => isset( $_POST['vst_as_doclabel'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_as_doclabel'] ) ) : '',
			);

			update_option( VST_Settings::OPTION, $st, false );
			if ( class_exists( 'VST_Cache' ) ) {
				VST_Cache::purge_all();
			}
		}
		$this->redirect( array( 'saved' => 1, 'tab' => 'tools' ) );
	}

	/** Kaydet: Merchant feed alanları (feed'in kendi option'ına DOKUNMAZ). */
	public function handle_save_merchant() {
		check_admin_referer( 'vst_save_merchant' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Yetkiniz yok.', 'velocity-storefront' ) );
		}

		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$st                             = $plugin->settings->all();
			$st['merchant_enabled']         = ! empty( $_POST['vst_merchant_enabled'] );
			$st['merchant_google_category'] = sanitize_text_field( wp_unslash( $_POST['vst_merchant_google_category'] ?? '' ) );
			$st['merchant_brand_fallback']  = sanitize_text_field( wp_unslash( $_POST['vst_merchant_brand_fallback'] ?? '' ) );
			$st['merchant_cache_mode']      = ( 'scheduled' === ( $_POST['vst_merchant_cache_mode'] ?? 'live' ) ) ? 'scheduled' : 'live';
			$st['merchant_cron_hour']       = max( 0, min( 23, (int) ( $_POST['vst_merchant_cron_hour'] ?? 3 ) ) );
			update_option( VST_Settings::OPTION, $st, false );

			// Zamanlamayı yeni ayara göre yeniden kur: her durumda temizle, "zamanlı" ise yeni saatten kur.
			wp_clear_scheduled_hook( 'vst_merchant_rebuild' );
			if ( 'scheduled' === $st['merchant_cache_mode'] && class_exists( 'VST_Merchant' ) ) {
				wp_schedule_event( VST_Merchant::next_hour_ts( $st['merchant_cron_hour'] ), 'daily', 'vst_merchant_rebuild' );
			}

			// İsteğe bağlı: kaydederken hemen üret (zamanlı moda geçişte ilk dosyayı oluşturmak için pratik).
			if ( ! empty( $_POST['vst_merchant_rebuild_now'] ) && $plugin->merchant && method_exists( $plugin->merchant, 'rebuild_feeds' ) ) {
				$plugin->merchant->rebuild_feeds();
			}
		}

		$this->redirect( array( 'saved' => 1, 'tab' => 'merchant' ) );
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
		$this->redirect( array( 'saved' => 1, 'tab' => 'setup' ) );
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
		$this->redirect( array( 'provisioned' => $errors ? 0 : 1, 'tab' => 'setup' ) );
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
