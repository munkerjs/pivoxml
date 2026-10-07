<?php
/**
 * Özel sipariş statüleri + kargo takip.
 *
 * - Yerleşik statüler: "Üretimde" (vst-production) ve "Kargoya Verildi" (vst-shipped, kargo takip alanlı).
 * - Ek statüler Velocity SaaS'ten REST ile eklenir/güncellenir (option: vst_custom_statuses).
 * - Kargo takip no / firma / URL sipariş meta'sında; admin sipariş ekranında elle girilir VEYA
 *   SaaS'ten REST ile yazılır; müşteri "Siparişlerim" detayında + sipariş e-postasında görür.
 * - HPOS + klasik post-tabanlı sipariş depolamanın ikisiyle de uyumlu (WC CRUD + iki filtre).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Order_Statuses
 */
class VST_Order_Statuses {

	const OPTION                = 'vst_custom_statuses';
	const META_TRACKING_NO      = '_vst_tracking_number';
	const META_TRACKING_CARRIER = '_vst_tracking_carrier';
	const META_TRACKING_URL     = '_vst_tracking_url';
	/** Sitede yerel düzenlenen kargo takip-URL şablonları (ad => şablon). Panel push'unu (vst_settings.carriers) EZER, onun tarafından ezilmez. */
	const OPTION_CARRIER_TPL    = 'vst_carrier_templates';
	const CARRIERS_SLUG         = 'velocity-carriers';

	/**
	 * Yerleşik statüler (anahtar => etiket). Anahtar 'wc-' ile prefixlidir (WooCommerce kuralı).
	 *
	 * @return array<string,string>
	 */
	public function builtin_statuses() {
		return array(
			'wc-vst-production' => __( 'Üretimde', 'velocity-storefront' ),
			'wc-vst-shipped'    => __( 'Kargoya Verildi', 'velocity-storefront' ),
		);
	}

	/**
	 * SaaS'ten eklenen özel statüler (option'dan). Anahtarlar 'wc-' prefixlenip döner.
	 *
	 * @return array<string,string>
	 */
	public function custom_statuses() {
		$stored = get_option( self::OPTION, array() );
		$out    = array();
		if ( is_array( $stored ) ) {
			foreach ( $stored as $item ) {
				if ( empty( $item['key'] ) || empty( $item['label'] ) ) {
					continue;
				}
				$key = 'wc-' . sanitize_key( $item['key'] );
				// Yerleşiklerin üzerine yazma.
				if ( array_key_exists( $key, $this->builtin_statuses() ) ) {
					continue;
				}
				$out[ $key ] = sanitize_text_field( $item['label'] );
			}
		}
		return $out;
	}

	/** @return array<string,string> Tüm statüler (yerleşik + özel). */
	public function all_statuses() {
		return array_merge( $this->builtin_statuses(), $this->custom_statuses() );
	}

	public function hooks() {
		add_action( 'init', array( $this, 'register_statuses' ) );
		add_filter( 'wc_order_statuses', array( $this, 'add_to_order_statuses' ) );
		add_filter( 'woocommerce_register_shop_order_post_statuses', array( $this, 'add_to_post_statuses' ) );

		// Admin sipariş ekranı: kargo takip alanları (klasik + HPOS ekranında aynı hook).
		add_action( 'woocommerce_admin_order_data_after_shipping_address', array( $this, 'admin_tracking_fields' ) );
		add_action( 'woocommerce_process_shop_order_meta', array( $this, 'save_tracking_fields' ) );

		// Müşteriye görünürlük: sipariş detayının ÜSTÜNDE (before_order_table) belirgin kart + sipariş e-postası.
		add_action( 'woocommerce_order_details_before_order_table', array( $this, 'customer_tracking_display' ) );
		// Sipariş EN ALTINDA "Sipariş Güncellenme Geçmişi" (müşteri notları); WC'nin üstteki varsayılanı CSS ile gizlenir.
		add_action( 'woocommerce_order_details_after_order_table', array( $this, 'order_updates_history' ) );
		add_action( 'woocommerce_email_after_order_table', array( $this, 'email_tracking_display' ), 10, 4 );

		// WP-admin > Velocity > Kargo Firmaları: takip-URL şablonlarını sitede düzenleme ekranı.
		add_action( 'admin_menu', array( $this, 'carriers_menu' ), 20 );
		add_action( 'admin_post_vst_carriers_save', array( $this, 'carriers_save' ) );
	}

	/** Statüleri WordPress'e kaydet (klasik post-status yolu için). */
	public function register_statuses() {
		foreach ( $this->all_statuses() as $key => $label ) {
			register_post_status(
				$key,
				array(
					'label'                     => $label,
					'public'                    => true,
					'exclude_from_search'       => false,
					'show_in_admin_all_list'    => true,
					'show_in_admin_status_list' => true,
					// translators: %s: sipariş adedi.
					'label_count'               => _n_noop(
						$label . ' <span class="count">(%s)</span>',
						$label . ' <span class="count">(%s)</span>'
					),
				)
			);
		}
	}

	/** WooCommerce sipariş-statü listesine ekle (dropdown + toplu işlem). */
	public function add_to_order_statuses( $statuses ) {
		$new = array();
		foreach ( $statuses as $key => $label ) {
			$new[ $key ] = $label;
			if ( 'wc-processing' === $key ) {
				foreach ( $this->all_statuses() as $k => $l ) {
					$new[ $k ] = $l;
				}
			}
		}
		// "İşleniyor" yoksa sona ekle (garanti).
		foreach ( $this->all_statuses() as $k => $l ) {
			if ( ! isset( $new[ $k ] ) ) {
				$new[ $k ] = $l;
			}
		}
		return $new;
	}

	/** HPOS: shop_order post-statülerine ekle. */
	public function add_to_post_statuses( $order_statuses ) {
		foreach ( $this->all_statuses() as $key => $label ) {
			$order_statuses[ $key ] = array(
				'label'                     => $label,
				'public'                    => false,
				'exclude_from_search'       => false,
				'show_in_admin_all_list'    => true,
				'show_in_admin_status_list' => true,
				// translators: %s: sipariş adedi.
				'label_count'               => _n_noop(
					$label . ' <span class="count">(%s)</span>',
					$label . ' <span class="count">(%s)</span>'
				),
			);
		}
		return $order_statuses;
	}

	/**
	 * Pivoxml'den push edilen kargo firmaları → ad => takip-URL şablonu haritası.
	 * Yeni biçim: [{name, template}]; eski biçim: [string] (şablonsuz). İkisini de destekler.
	 *
	 * @return array<string,string> ad => şablon ({tracking} yer tutuculu).
	 */
	private static function pushed_carriers_map() {
		$s   = get_option( 'vst_settings', array() );
		$raw = ( is_array( $s ) && ! empty( $s['carriers'] ) && is_array( $s['carriers'] ) ) ? $s['carriers'] : array();
		$out = array();
		foreach ( $raw as $item ) {
			if ( is_array( $item ) ) {
				$name = isset( $item['name'] ) ? trim( (string) $item['name'] ) : '';
				if ( '' !== $name ) {
					$out[ $name ] = isset( $item['template'] ) ? (string) $item['template'] : '';
				}
			} elseif ( is_string( $item ) ) {
				$name = trim( $item );
				if ( '' !== $name ) {
					$out[ $name ] = '';
				}
			}
		}
		return $out;
	}

	/** Sitede yerel düzenlenmiş şablonlar (ad => şablon). */
	private static function local_templates() {
		$raw = get_option( self::OPTION_CARRIER_TPL, array() );
		$out = array();
		if ( is_array( $raw ) ) {
			foreach ( $raw as $name => $tpl ) {
				$name = trim( (string) $name );
				if ( '' !== $name ) {
					$out[ $name ] = trim( (string) $tpl );
				}
			}
		}
		return $out;
	}

	/** Yerel şablon yoksa listelenecek yaygın TR firmalar (şablonsuz). */
	private static function default_carrier_names() {
		return array( 'Aras Kargo', 'Yurtiçi Kargo', 'MNG Kargo', 'PTT Kargo', 'Sürat Kargo', 'UPS Kargo', 'HepsiJET', 'Trendyol Express', 'Kolay Gelsin', 'Sendeo', 'Ceva Kargo', 'DHL' );
	}

	/**
	 * Geçerli firma => şablon haritası: panelden gelenler (yoksa yaygın TR listesi) + yerel düzenlemeler.
	 * Yerel şablon dolu ise panelinkini ezer; yerel-yalnız firmalar da listeye eklenir.
	 *
	 * @return array<string,string>
	 */
	private static function carriers_map() {
		$out = self::pushed_carriers_map();
		if ( empty( $out ) ) {
			$out = array_fill_keys( self::default_carrier_names(), '' );
		}
		foreach ( self::local_templates() as $name => $tpl ) {
			if ( '' !== $tpl || ! isset( $out[ $name ] ) ) {
				$out[ $name ] = $tpl;
			}
		}
		return $out;
	}

	/** Kargo firma adları (selectbox). */
	private function carrier_names() {
		return array_keys( self::carriers_map() );
	}

	/** Bir kargo firmasının takip-URL şablonu (yoksa ''). */
	private static function carrier_template( $name ) {
		$map = self::carriers_map();
		if ( isset( $map[ $name ] ) ) {
			return $map[ $name ];
		}
		// Siparişe yazılan ad büyük/küçük harf farklı olabilir ("Hepsijet" / "HepsiJET").
		$needle = function_exists( 'mb_strtolower' ) ? mb_strtolower( $name, 'UTF-8' ) : strtolower( $name );
		foreach ( $map as $n => $tpl ) {
			if ( ( function_exists( 'mb_strtolower' ) ? mb_strtolower( $n, 'UTF-8' ) : strtolower( $n ) ) === $needle ) {
				return $tpl;
			}
		}
		return '';
	}

	/**
	 * Siparişin gösterilecek takip URL'i: firma şablonu varsa GÜNCEL şablondan türetilir (şablon düzeltilince
	 * eski siparişlerin linki de düzelir); yoksa siparişe kayıtlı URL.
	 */
	public static function resolve_tracking_url( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return '';
		}
		$derived = self::build_tracking_url( (string) $order->get_meta( self::META_TRACKING_CARRIER ), (string) $order->get_meta( self::META_TRACKING_NO ) );
		return '' !== $derived ? $derived : trim( (string) $order->get_meta( self::META_TRACKING_URL ) );
	}

	/** Takip no + şablondan takip URL'i üret ({tracking} yer tutucu; yoksa sona ekle). Şablon/no boş ya da http değilse ''. */
	private static function build_tracking_url( $carrier, $number ) {
		$tpl = trim( (string) self::carrier_template( trim( (string) $carrier ) ) );
		$num = trim( (string) $number );
		if ( '' === $tpl || '' === $num || 0 !== stripos( $tpl, 'http' ) ) {
			return '';
		}
		return ( false !== strpos( $tpl, '{tracking}' ) )
			? str_replace( '{tracking}', rawurlencode( $num ), $tpl )
			: $tpl . rawurlencode( $num );
	}

	/** Admin sipariş ekranında kargo takip giriş alanları. */
	public function admin_tracking_fields( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		echo '<div class="vst-tracking" style="clear:both;padding-top:10px">';
		echo '<h3>' . esc_html__( 'Kargo Takip', 'velocity-storefront' ) . '</h3>';
		woocommerce_wp_text_input(
			array(
				'id'    => 'vst_tracking_number',
				'label' => __( 'Takip No', 'velocity-storefront' ),
				'value' => $order->get_meta( self::META_TRACKING_NO ),
			)
		);
		// Kargo Firması: SELECTBOX (pivoxml'den push edilen firmalar, yoksa yaygın TR kargo listesi) + mevcut değeri koru.
		$cur_carrier = (string) $order->get_meta( self::META_TRACKING_CARRIER );
		$carrier_opts = array( '' => __( 'Firma seçin…', 'velocity-storefront' ) );
		foreach ( $this->carrier_names() as $cn ) {
			$carrier_opts[ $cn ] = $cn;
		}
		if ( '' !== $cur_carrier && ! isset( $carrier_opts[ $cur_carrier ] ) ) {
			$carrier_opts[ $cur_carrier ] = $cur_carrier; // eski/özel değer listede yoksa kaybolmasın
		}
		woocommerce_wp_select(
			array(
				'id'      => 'vst_tracking_carrier',
				'label'   => __( 'Kargo Firması', 'velocity-storefront' ),
				'value'   => $cur_carrier,
				'options' => $carrier_opts,
			)
		);
		// Takip URL: kargo firması seçip kaydedince firmanın şablonundan OTOMATİK dolar (elle girmeye gerek yok);
		// şablon yoksa elle de girilebilir. Müşteri sipariş detayındaki karttan bu URL'e tıklayıp kargoyu takip eder.
		woocommerce_wp_text_input(
			array(
				'id'          => 'vst_tracking_url',
				'label'       => __( 'Takip URL', 'velocity-storefront' ),
				'value'       => $order->get_meta( self::META_TRACKING_URL ),
				'placeholder' => 'https://',
				'description' => __( 'Kargo firması + takip no kaydedilince firmanın şablonundan otomatik oluşur. Elle girmenize gerek yok.', 'velocity-storefront' ),
			)
		);
		echo '</div>';
	}

	/** Admin sipariş kaydında kargo takip alanlarını yaz. */
	public function save_tracking_fields( $order_id ) {
		// WooCommerce'in kendi sipariş-kaydetme nonce'u bu hook'u koruyor; ayrıca yetki kontrolü.
		if ( ! current_user_can( 'edit_shop_orders' ) ) {
			return;
		}
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}
		$number  = isset( $_POST['vst_tracking_number'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_tracking_number'] ) ) : (string) $order->get_meta( self::META_TRACKING_NO );
		$carrier = isset( $_POST['vst_tracking_carrier'] ) ? sanitize_text_field( wp_unslash( $_POST['vst_tracking_carrier'] ) ) : (string) $order->get_meta( self::META_TRACKING_CARRIER );
		$order->update_meta_data( self::META_TRACKING_NO, $number );
		$order->update_meta_data( self::META_TRACKING_CARRIER, $carrier );
		// Takip URL: ÖNCELİK firma şablonundan türetilen (otomatik); yoksa formdaki değer (elle/fallback);
		// takip no boşsa temizle. Şablon varsa elle girileni EZER (istek: "şablondan gelen URL'i bas").
		$derived = self::build_tracking_url( $carrier, $number );
		if ( '' !== $derived ) {
			$order->update_meta_data( self::META_TRACKING_URL, esc_url_raw( $derived ) );
		} elseif ( isset( $_POST['vst_tracking_url'] ) ) {
			$order->update_meta_data( self::META_TRACKING_URL, esc_url_raw( wp_unslash( $_POST['vst_tracking_url'] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		} elseif ( '' === trim( $number ) ) {
			$order->update_meta_data( self::META_TRACKING_URL, '' );
		}
		$order->save();
	}

	/** Müşteri sipariş detayında BELİRGİN kargo takip kartı (sipariş tablosunun ÜSTÜNDE). Tema-bağımsız satır içi CSS. */
	public function customer_tracking_display( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$no = trim( (string) $order->get_meta( self::META_TRACKING_NO ) );
		if ( '' === $no ) {
			return;
		}
		$carrier = trim( (string) $order->get_meta( self::META_TRACKING_CARRIER ) );
		$url     = self::resolve_tracking_url( $order );

		static $css_done = false;
		if ( ! $css_done ) {
			$css_done = true;
			echo '<style>.vst-ct{margin:0 0 22px;border:1px solid #d6e6f5;background:linear-gradient(180deg,#f2f8ff,#eaf3fe);border-radius:14px;padding:16px 18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}'
				. '.vst-ct-ico{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:12px;background:#1e6fd6;color:#fff}'
				. '.vst-ct-ico svg{width:28px;height:28px}'
				. '.vst-ct-body{flex:1 1 200px;min-width:0}'
				. '.vst-ct-title{font-weight:800;font-size:16px;color:#0f2c52;margin:0 0 3px}'
				. '.vst-ct-meta{font-size:14px;color:#3a5476;line-height:1.5}'
				. '.vst-ct-meta b{color:#0f2c52;letter-spacing:.3px}'
				. '.vst-ct-btn{flex:0 0 auto;display:inline-flex;align-items:center;gap:8px;background:#1e6fd6;color:#fff!important;font-weight:700;font-size:14px;text-decoration:none;padding:11px 18px;border-radius:10px;line-height:1}'
				. '.vst-ct-btn:hover{background:#175bb0;color:#fff!important}'
				. '@media(max-width:600px){.vst-ct-btn{width:100%;justify-content:center}}</style>';
		}

		$truck = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="4" width="14" height="11" rx="1.5"/><path d="M15 8h4l3 3v4h-7z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>';

		echo '<section class="vst-customer-tracking woocommerce-order-tracking">';
		echo '<div class="vst-ct">';
		echo '<span class="vst-ct-ico">' . $truck . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput -- statik güvenli SVG.
		echo '<div class="vst-ct-body">';
		echo '<div class="vst-ct-title">' . esc_html__( 'Siparişiniz Kargoya Verildi', 'velocity-storefront' ) . '</div>';
		echo '<div class="vst-ct-meta">';
		if ( '' !== $carrier ) {
			echo esc_html( $carrier ) . ' &middot; ';
		}
		echo esc_html__( 'Takip No', 'velocity-storefront' ) . ': <b>' . esc_html( $no ) . '</b>';
		echo '</div></div>';
		if ( '' !== $url ) {
			echo '<a class="vst-ct-btn" href="' . esc_url( $url ) . '" target="_blank" rel="noopener nofollow">'
				. esc_html__( 'Kargonu Takip Et', 'velocity-storefront' ) . ' &rarr;</a>';
		}
		echo '</div></section>';
	}

	/**
	 * Sipariş EN ALTINDA "Sipariş Güncellenme Geçmişi" (müşteriye açık sipariş notları) — dikey timeline kartı.
	 * WC/temanın üstte gösterdiği varsayılan `.woocommerce-OrderUpdates` listesi CSS ile gizlenir (buraya taşındı).
	 */
	public function order_updates_history( $order ) {
		if ( ! $order instanceof WC_Order || ! function_exists( 'wc_get_order_notes' ) ) {
			return;
		}
		$notes = wc_get_order_notes( array( 'order_id' => $order->get_id(), 'type' => 'customer' ) );
		if ( empty( $notes ) ) {
			return;
		}
		static $css = false;
		if ( ! $css ) {
			$css = true;
			echo '<style>.woocommerce-OrderUpdates,ul.order_notes{display:none!important}'
				. '.vst-oh{margin:24px 0 0;border:1px solid #e5e7eb;border-radius:14px;padding:16px 18px;background:#fafafa}'
				. '.vst-oh-title{font-weight:800;font-size:16px;color:#111827;margin:0 0 14px}'
				. '.vst-oh-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}'
				. '.vst-oh-item{position:relative;padding:0 0 0 22px}'
				. '.vst-oh-item::before{content:"";position:absolute;left:3px;top:5px;width:9px;height:9px;border-radius:50%;background:#1e6fd6;z-index:1}'
				. '.vst-oh-item::after{content:"";position:absolute;left:7px;top:16px;bottom:-16px;width:1px;background:#e0e0e0}'
				. '.vst-oh-item:last-child::after{display:none}'
				. '.vst-oh-date{font-size:12.5px;color:#6b7280;margin:0 0 2px}'
				. '.vst-oh-text{font-size:14px;color:#374151;margin:0;line-height:1.5}.vst-oh-text p{margin:0}</style>';
		}
		echo '<section class="vst-oh woocommerce-OrderUpdates-vst">';
		echo '<h2 class="vst-oh-title">' . esc_html__( 'Sipariş Güncellenme Geçmişi', 'velocity-storefront' ) . '</h2>';
		echo '<ul class="vst-oh-list">';
		foreach ( $notes as $note ) {
			$when = ( isset( $note->date_created ) && is_object( $note->date_created ) && is_callable( array( $note->date_created, 'date_i18n' ) ) )
				? $note->date_created->date_i18n( 'd.m.Y H:i' )
				: '';
			echo '<li class="vst-oh-item">';
			if ( '' !== $when ) {
				echo '<div class="vst-oh-date">' . esc_html( $when ) . '</div>';
			}
			echo '<div class="vst-oh-text">' . wp_kses_post( wpautop( (string) $note->content ) ) . '</div>';
			echo '</li>';
		}
		echo '</ul></section>';
	}

	/** Sipariş e-postasında kargo takip. */
	public function email_tracking_display( $order, $sent_to_admin, $plain_text, $email ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$no = $order->get_meta( self::META_TRACKING_NO );
		if ( ! $no ) {
			return;
		}
		$carrier = $order->get_meta( self::META_TRACKING_CARRIER );
		$url     = self::resolve_tracking_url( $order );
		$line    = trim( ( $carrier ? $carrier . ': ' : '' ) . $no . ( $url ? ' — ' . $url : '' ) );

		if ( $plain_text ) {
			echo "\n" . esc_html__( 'Kargo Takip', 'velocity-storefront' ) . ': ' . esc_html( $line ) . "\n";
		} else {
			echo '<h2>' . esc_html__( 'Kargo Takip', 'velocity-storefront' ) . '</h2><p>' . esc_html( $line ) . '</p>';
		}
	}

	/* ───────────────────────── WP-admin: Kargo Firmaları ekranı ───────────────────────── */

	public function carriers_menu() {
		add_submenu_page( 'velocity', __( 'Kargo Firmaları', 'velocity-storefront' ), __( 'Kargo Firmaları', 'velocity-storefront' ), 'manage_woocommerce', self::CARRIERS_SLUG, array( $this, 'carriers_render' ) );
	}

	/** Şablon geçerli mi: boş (panel/varsayılan kullanılır) ya da http(s) ile başlayan, makul uzunlukta URL. */
	private static function valid_template( $tpl ) {
		return '' === $tpl || ( strlen( $tpl ) <= 500 && preg_match( '#^https?://#i', $tpl ) );
	}

	public function carriers_render() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'Bu sayfaya erişim yetkiniz yok.', 'velocity-storefront' ) );
		}
		$pushed = self::pushed_carriers_map();
		$local  = self::local_templates();
		$names  = array_keys( self::carriers_map() );
		$notice = isset( $_GET['vst_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['vst_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Kargo Firmaları', 'velocity-storefront' ); ?></h1>
			<?php if ( '' !== $notice ) : ?>
				<div class="notice notice-success is-dismissible"><p><?php echo esc_html( $notice ); ?></p></div>
			<?php endif; ?>
			<p style="max-width:820px"><?php echo wp_kses_post( __( 'Müşterinin “Kargonu Takip Et” butonu bu şablonlardan oluşur. Şablonda takip numarasının geleceği yere <code>{tracking}</code> yazın (ör. <code>https://kargo.com/takip?no={tracking}</code>). Yer tutucu yoksa numara sona eklenir. Buradaki değer panelden gelen şablonun önüne geçer; boş bırakırsanız panelin şablonu kullanılır. Şablon değişince mevcut siparişlerin takip linkleri de güncel şablondan gösterilir.', 'velocity-storefront' ) ); ?></p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="vst_carriers_save">
				<?php wp_nonce_field( 'vst_carriers_save', 'vst_nonce' ); ?>
				<table class="widefat striped" style="max-width:1100px">
					<thead><tr>
						<th style="width:200px"><?php esc_html_e( 'Kargo Firması', 'velocity-storefront' ); ?></th>
						<th><?php esc_html_e( 'Takip URL şablonu', 'velocity-storefront' ); ?></th>
						<th style="width:130px"><?php esc_html_e( 'Kaynak', 'velocity-storefront' ); ?></th>
						<th style="width:80px"><?php esc_html_e( 'Kaldır', 'velocity-storefront' ); ?></th>
					</tr></thead>
					<tbody>
					<?php foreach ( $names as $i => $name ) :
						$panel_tpl = isset( $pushed[ $name ] ) ? $pushed[ $name ] : '';
						$local_tpl = isset( $local[ $name ] ) ? $local[ $name ] : '';
						$local_only = ! isset( $pushed[ $name ] ) && ! in_array( $name, self::default_carrier_names(), true );
						if ( '' !== $local_tpl ) {
							$source = __( 'Sitede düzenlendi', 'velocity-storefront' );
						} elseif ( isset( $pushed[ $name ] ) ) {
							$source = __( 'Panelden', 'velocity-storefront' );
						} else {
							$source = __( 'Varsayılan liste', 'velocity-storefront' );
						}
						?>
						<tr>
							<td><strong><?php echo esc_html( $name ); ?></strong><input type="hidden" name="vst_carrier[<?php echo (int) $i; ?>][name]" value="<?php echo esc_attr( $name ); ?>"></td>
							<td>
								<input type="url" class="large-text code" name="vst_carrier[<?php echo (int) $i; ?>][template]" value="<?php echo esc_attr( $local_tpl ); ?>" placeholder="<?php echo esc_attr( '' !== $panel_tpl ? $panel_tpl : 'https://…{tracking}' ); ?>">
								<?php if ( '' !== $panel_tpl && '' !== $local_tpl ) : ?>
									<p class="description"><?php esc_html_e( 'Panel şablonu:', 'velocity-storefront' ); ?> <code><?php echo esc_html( $panel_tpl ); ?></code></p>
								<?php endif; ?>
							</td>
							<td><?php echo esc_html( $source ); ?></td>
							<td><?php if ( $local_only ) : ?><label><input type="checkbox" name="vst_carrier[<?php echo (int) $i; ?>][remove]" value="1"> <?php esc_html_e( 'Sil', 'velocity-storefront' ); ?></label><?php else : ?>—<?php endif; ?></td>
						</tr>
					<?php endforeach; ?>
						<tr>
							<td><input type="text" class="regular-text" name="vst_new_name" maxlength="80" placeholder="<?php esc_attr_e( 'Yeni firma adı', 'velocity-storefront' ); ?>"></td>
							<td><input type="url" class="large-text code" name="vst_new_template" placeholder="https://…{tracking}"></td>
							<td colspan="2"><?php esc_html_e( 'Yeni firma ekle', 'velocity-storefront' ); ?></td>
						</tr>
					</tbody>
				</table>
				<p><label><input type="checkbox" name="vst_rewrite_orders" value="1" checked> <?php esc_html_e( 'Kaydedince mevcut siparişlerdeki kayıtlı takip linklerini de güncel şablonlarla yeniden yaz', 'velocity-storefront' ); ?></label></p>
				<?php submit_button( __( 'Kaydet', 'velocity-storefront' ) ); ?>
			</form>
		</div>
		<?php
	}

	public function carriers_save() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'Bu işlem için yetkiniz yok.', 'velocity-storefront' ), 403 );
		}
		check_admin_referer( 'vst_carriers_save', 'vst_nonce' );
		$rows    = isset( $_POST['vst_carrier'] ) && is_array( $_POST['vst_carrier'] ) ? wp_unslash( $_POST['vst_carrier'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		$local   = array();
		$invalid = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$name = isset( $row['name'] ) ? sanitize_text_field( (string) $row['name'] ) : '';
			$tpl  = isset( $row['template'] ) ? trim( (string) $row['template'] ) : '';
			if ( '' === $name || ! empty( $row['remove'] ) ) {
				continue;
			}
			if ( ! self::valid_template( $tpl ) ) {
				$invalid[] = $name;
				continue;
			}
			$local[ $name ] = '' === $tpl ? '' : esc_url_raw( $tpl );
		}
		$new_name = isset( $_POST['vst_new_name'] ) ? substr( sanitize_text_field( wp_unslash( $_POST['vst_new_name'] ) ), 0, 80 ) : '';
		$new_tpl  = isset( $_POST['vst_new_template'] ) ? trim( (string) wp_unslash( $_POST['vst_new_template'] ) ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		if ( '' !== $new_name ) {
			if ( self::valid_template( $new_tpl ) ) {
				$local[ $new_name ] = '' === $new_tpl ? '' : esc_url_raw( $new_tpl );
			} else {
				$invalid[] = $new_name;
			}
		}
		// Boş şablonlu panel/varsayılan firmalar yerel kayıt gerektirmez; yalnız yerel-yalnız (eklenen) firmalar boş da olsa saklanır.
		$known = array_merge( array_keys( self::pushed_carriers_map() ), self::default_carrier_names() );
		foreach ( $local as $name => $tpl ) {
			if ( '' === $tpl && in_array( $name, $known, true ) ) {
				unset( $local[ $name ] );
			}
		}
		update_option( self::OPTION_CARRIER_TPL, $local, false );

		$msg = __( 'Kargo firmaları kaydedildi.', 'velocity-storefront' );
		if ( ! empty( $_POST['vst_rewrite_orders'] ) ) {
			/* translators: %d: güncellenen sipariş sayısı */
			$msg .= ' ' . sprintf( __( '%d siparişin takip linki güncellendi.', 'velocity-storefront' ), $this->rewrite_order_tracking_urls() );
		}
		if ( $invalid ) {
			/* translators: %s: firma adları */
			$msg .= ' ' . sprintf( __( 'Geçersiz şablon (http/https ile başlamalı), kaydedilmedi: %s', 'velocity-storefront' ), implode( ', ', $invalid ) );
		}
		wp_safe_redirect( add_query_arg( array( 'page' => self::CARRIERS_SLUG, 'vst_msg' => rawurlencode( $msg ) ), admin_url( 'admin.php' ) ) );
		exit;
	}

	/** Takip no'lu siparişlerin kayıtlı URL'ini güncel şablondan yeniden yazar (şablonu olmayan firmaya dokunmaz). En fazla 5000 sipariş. */
	private function rewrite_order_tracking_urls() {
		if ( ! function_exists( 'wc_get_orders' ) ) {
			return 0;
		}
		$updated = 0;
		for ( $page = 1; $page <= 50; $page++ ) {
			$orders = wc_get_orders(
				array(
					'limit'      => 100,
					'paged'      => $page,
					'orderby'    => 'date',
					'order'      => 'DESC',
					'type'       => 'shop_order',
					'meta_query' => array( array( 'key' => self::META_TRACKING_NO, 'compare' => 'EXISTS' ) ), // phpcs:ignore WordPress.DB.SlowDBQuery
				)
			);
			if ( empty( $orders ) ) {
				break;
			}
			foreach ( $orders as $order ) {
				$url = self::build_tracking_url( (string) $order->get_meta( self::META_TRACKING_CARRIER ), (string) $order->get_meta( self::META_TRACKING_NO ) );
				if ( '' !== $url && $url !== (string) $order->get_meta( self::META_TRACKING_URL ) ) {
					$order->update_meta_data( self::META_TRACKING_URL, esc_url_raw( $url ) );
					$order->save_meta_data();
					$updated++;
				}
			}
			if ( count( $orders ) < 100 ) {
				break;
			}
		}
		return $updated;
	}
}
