<?php
/**
 * Dönüşüm widget'ı: adet-paketi teklifi (quantity bundle) + hediye + minimum adet.
 *
 * Ürün detayında kademeli paket sunar: "1 adet 699₺", "2 adet 1200₺ (En Popüler) + HEDİYE", vb.
 * Seçilen kademe sepete o adet + paket fiyatıyla eklenir; hediye ürün 0₺ olarak eklenir.
 * Yapılandırma: ürün meta `_vst_bundle` (JSON) — ürün ekranından VEYA SaaS'ten REST ile.
 *
 * REST: GET/POST velocity/v1/products/{id}/bundle
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Bundle
 */
class VST_Bundle {

	const META_BUNDLE  = '_vst_bundle';
	const META_MIN_QTY = '_vst_min_qty';

	/** @var bool Hediye eklerken sonsuz döngü koruması. */
	private static $adding_gift = false;

	public function hooks() {
		// Ürün ekranı metabox — SALT-OKUNUR (kaynak pivoxml; WP-admin'den kaydetme _vst_bundle'ı EZMEZ).
		add_action( 'add_meta_boxes', array( $this, 'add_metabox' ) );

		// Frontend: ürün detayında widget + varlıklar.
		add_action( 'woocommerce_before_add_to_cart_button', array( $this, 'render_widget' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ) );

		// Sepet mantığı.
		add_filter( 'woocommerce_add_cart_item_data', array( $this, 'capture_tier' ), 10, 3 );
		// OTORİTE: min-adet N>1 olan (paket olmayan) satırların adedini N'in katına sabitle — sepet sayfası +
		// offcanvas + AJAX'ın hepsini tek noktadan kapsar; istemci (tema +/-) baypas edilse bile geçerli.
		add_action( 'woocommerce_before_calculate_totals', array( $this, 'snap_min_qty' ), 5 );
		add_action( 'woocommerce_before_calculate_totals', array( $this, 'apply_prices' ), 20 );
		add_action( 'woocommerce_add_to_cart', array( $this, 'maybe_add_gift' ), 20, 6 );
		add_filter( 'woocommerce_get_item_data', array( $this, 'cart_item_meta' ), 10, 2 );

		// Minimum adet.
		add_filter( 'woocommerce_quantity_input_args', array( $this, 'min_qty_input' ), 10, 2 );
		add_filter( 'woocommerce_add_to_cart_validation', array( $this, 'min_qty_validate' ), 10, 3 );
		add_filter( 'woocommerce_update_cart_validation', array( $this, 'min_qty_validate_update' ), 10, 4 );

		// Kategori/liste (loop): standart "Sepete Ekle" AJAX butonu KALIR ("Ürüne Git" kaldırıldı — bazı
		// arşivlerde kart düzenini bozuyordu). Yalnız eklenecek adedi min'e çekeriz → min-adet doğrulaması
		// loop'tan da geçer. args = AJAX yolu (data-quantity); link = JS kapalı yolu (href'e &quantity ekle).
		add_filter( 'woocommerce_loop_add_to_cart_args', array( $this, 'loop_add_to_cart_args' ), 10, 2 );
		add_filter( 'woocommerce_loop_add_to_cart_link', array( $this, 'loop_min_qty_href' ), 10, 2 );

		// Paket/hediye satırının adedini sepette KİLİTLE (müşteri adedi oynatıp fiyatı düşüremesin).
		add_filter( 'woocommerce_cart_item_quantity', array( $this, 'lock_bundle_qty' ), 10, 3 );

		// REST.
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	/* ------------------------------------------------------------------ Config */

	/** @return array{enabled:bool,heading:string,tiers:array} */
	public function get_bundle( $product_id ) {
		$raw  = get_post_meta( $product_id, self::META_BUNDLE, true );
		$data = is_string( $raw ) && '' !== $raw ? json_decode( $raw, true ) : ( is_array( $raw ) ? $raw : array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		$tiers = array();
		if ( ! empty( $data['tiers'] ) && is_array( $data['tiers'] ) ) {
			foreach ( $data['tiers'] as $t ) {
				$qty = isset( $t['qty'] ) ? intval( $t['qty'] ) : 0;
				if ( $qty < 1 ) {
					continue;
				}
				$tiers[] = array(
					'qty'     => $qty,
					'price'   => isset( $t['price'] ) ? floatval( $t['price'] ) : 0,
					'compare' => isset( $t['compare'] ) ? floatval( $t['compare'] ) : 0,
					'badge'   => isset( $t['badge'] ) ? (string) $t['badge'] : '',
					'gift'    => isset( $t['gift'] ) ? intval( $t['gift'] ) : 0,
				);
			}
		}
		return array(
			'enabled' => ! empty( $data['enabled'] ) && $tiers,
			'heading' => isset( $data['heading'] ) ? (string) $data['heading'] : '',
			'tiers'   => $tiers,
		);
	}

	public function get_min_qty( $product_id ) {
		// Per-ürün override > SaaS'ten beslenen mağaza-geneli (site-bağımsız) ayar.
		$per = intval( get_post_meta( $product_id, self::META_MIN_QTY, true ) );
		if ( $per > 1 ) {
			return $per;
		}
		$plugin = VST_Plugin::instance();
		return ( $plugin && $plugin->settings ) ? $plugin->settings->global_min_qty() : 1;
	}

	/* ------------------------------------------------------------------ Frontend */

	public function enqueue() {
		if ( ! function_exists( 'is_product' ) || ! is_product() ) {
			return;
		}
		wp_enqueue_style( 'vst-bundle', VST_URL . 'assets/bundle.css', array(), VST_VERSION );
		wp_enqueue_script( 'vst-bundle', VST_URL . 'assets/bundle.js', array( 'jquery' ), VST_VERSION, true );
	}

	/**
	 * Adet-paketi görünüm ayarı (SaaS Tasarım tabı → vst_settings['bundle_style']).
	 * Eksik/boş = varsayılan (göster/gizle hepsi açık, renkler boş).
	 *
	 * @return array
	 */
	private function bundle_style() {
		$plugin = VST_Plugin::instance();
		$s      = ( $plugin && $plugin->settings ) ? $plugin->settings->get( 'bundle_style' ) : null;
		if ( class_exists( 'VST_Settings' ) ) {
			return array_merge( VST_Settings::default_bundle_style(), is_array( $s ) ? $s : array() );
		}
		return is_array( $s ) ? $s : array();
	}

	public function render_widget() {
		global $product;
		if ( ! $product instanceof WC_Product ) {
			return;
		}
		if ( VST_Ask_Price::hidden( $product ) ) { return; } // Paket fiyatları da görünür fiyatı sızdırmasın.
		$bundle = $this->get_bundle( $product->get_id() );
		if ( empty( $bundle['enabled'] ) ) {
			return;
		}
		$sym = get_woocommerce_currency_symbol();
		$st  = $this->bundle_style();

		// Fiyat alanı görünürlükleri (gönderilmemişse açık).
		$show_unit    = ! isset( $st['showUnit'] ) || $st['showUnit'];
		$show_save    = ! isset( $st['showSave'] ) || $st['showSave'];
		$show_pct     = ! isset( $st['showPct'] ) || $st['showPct'];
		$show_compare = ! isset( $st['showCompare'] ) || $st['showCompare'];
		$show_badge   = ! isset( $st['showBadge'] ) || $st['showBadge'];

		// Renkler → `.vst-bundle` üzerinde inline CSS değişkenleri (--vb-*); boş olan bundle.css var() fallback'ine döner.
		$vmap = array(
			'cardBg'     => '--vb-card-bg',
			'cardBorder' => '--vb-card-border',
			'selBg'      => '--vb-sel-bg',
			'selBorder'  => '--vb-sel-border',
			'heading'    => '--vb-heading',
			'qty'        => '--vb-qty',
			'price'      => '--vb-price',
			'unit'       => '--vb-unit',
			'save'       => '--vb-save',
			'compare'    => '--vb-compare',
			'badgeBg'    => '--vb-badge-bg',
			'badgeText'  => '--vb-badge-text',
			'pctBg'      => '--vb-pct-bg',
			'pctText'    => '--vb-pct-text',
		);
		$vars = '';
		foreach ( $vmap as $key => $cssvar ) {
			$val = isset( $st[ $key ] ) ? (string) $st[ $key ] : '';
			if ( '' !== $val && preg_match( '/^#[0-9a-fA-F]{3,8}$/', $val ) ) {
				$vars .= $cssvar . ':' . $val . ';';
			}
		}
		// Başlık hizası + dış/iç boşluklar (varsayılanlı → daima yayılır).
		$align = ( isset( $st['headingAlign'] ) && in_array( $st['headingAlign'], array( 'left', 'center', 'right' ), true ) ) ? $st['headingAlign'] : 'center';
		$vars .= '--vb-heading-align:' . $align . ';';
		$vars .= sprintf(
			'--vb-margin:%dpx %dpx %dpx %dpx;--vb-pad:%dpx %dpx %dpx %dpx;',
			isset( $st['marginTop'] ) ? (int) $st['marginTop'] : 18,
			isset( $st['marginRight'] ) ? (int) $st['marginRight'] : 0,
			isset( $st['marginBottom'] ) ? (int) $st['marginBottom'] : 18,
			isset( $st['marginLeft'] ) ? (int) $st['marginLeft'] : 0,
			isset( $st['padTop'] ) ? (int) $st['padTop'] : 14,
			isset( $st['padRight'] ) ? (int) $st['padRight'] : 16,
			isset( $st['padBottom'] ) ? (int) $st['padBottom'] : 14,
			isset( $st['padLeft'] ) ? (int) $st['padLeft'] : 16
		);
		// Vurgu rengi = marka kiti/palet accent'i → widget'a inline yaz (tema --vst-accent yazmasa da uygulanır).
		$plugin = VST_Plugin::instance();
		$kit    = ( $plugin && $plugin->settings ) ? $plugin->settings->get( 'brand_kit' ) : null;
		if ( is_array( $kit ) && ! empty( $kit['accent'] ) && preg_match( '/^#[0-9a-fA-F]{3,8}$/', (string) $kit['accent'] ) ) {
			$vars .= '--vst-accent:' . $kit['accent'] . ';';
		}
		$style_attr = $vars ? ' style="' . esc_attr( $vars ) . '"' : '';

		// "1 adet" referans birim fiyatı = ilk kademenin birim fiyatı → her kademedeki % indirim buna göre.
		$base_unit = 0.0;
		if ( ! empty( $bundle['tiers'][0] ) && (int) $bundle['tiers'][0]['qty'] > 0 ) {
			$base_unit = (float) $bundle['tiers'][0]['price'] / (int) $bundle['tiers'][0]['qty'];
		}

		echo '<div class="vst-bundle"' . $style_attr . '>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- $style_attr yukarıda esc_attr'lı.
		if ( $bundle['heading'] ) {
			echo '<div class="vst-bundle-heading">' . esc_html( $bundle['heading'] ) . '</div>';
		}
		echo '<input type="hidden" name="vst_tier" id="vst_tier" value="0">';
		echo '<div class="vst-tiers">';
		// "Eski fiyat" = tek tek alma bedeli; CANLI birim fiyatla sınırlanır (indirim dönemi): kayıtlı karşılaştırma normal
		// fiyattan çözüldüğü için indirimde şişerdi → Google Merchant "yanıltıcı fiyat". Canlı fiyat yoksa kayıtlı değer.
		$live_unit = function_exists( 'wc_get_price_to_display' ) ? (float) wc_get_price_to_display( $product ) : 0.0;
		foreach ( $bundle['tiers'] as $i => $t ) {
			$per_line = $t['price'];
			$compare  = $t['compare'];
			if ( $live_unit > 0 && (int) $t['qty'] > 0 ) {
				$compare = min( (float) $compare, round( $live_unit * (int) $t['qty'], 2 ) );
			}
			$save     = $compare > $per_line ? $compare - $per_line : 0;
			$gift     = $t['gift'] ? wc_get_product( $t['gift'] ) : null;
			// Birim fiyat + "1 adet"e göre yüzde indirim (müşteriye net özet).
			$unit = (int) $t['qty'] > 0 ? (float) $per_line / (int) $t['qty'] : (float) $per_line;
			$pct  = ( $base_unit > 0 && $unit < $base_unit ) ? (int) round( ( 1 - $unit / $base_unit ) * 100 ) : 0;

			printf( '<label class="vst-tier%s" data-idx="%d" data-qty="%d">', 0 === $i ? ' is-selected' : '', (int) $i, (int) $t['qty'] );
			if ( $show_badge && $t['badge'] ) {
				echo '<span class="vst-tier-badge">' . esc_html( $t['badge'] ) . '</span>';
			}
			echo '<span class="vst-tier-main">';
			echo '<span class="vst-tier-radio"><input type="radio" name="vst_tier_radio" value="' . (int) $i . '"' . checked( $i, 0, false ) . '></span>';
			echo '<span class="vst-tier-info"><span class="vst-tier-qty">' . esc_html( $t['qty'] ) . ' ' . esc_html__( 'ADET', 'velocity-storefront' );
			if ( $show_pct && $pct > 0 ) {
				/* translators: %d: indirim yüzdesi */
				echo ' <span class="vst-tier-pct">' . esc_html( sprintf( __( '%%%d indirim', 'velocity-storefront' ), $pct ) ) . '</span>';
			}
			echo '</span>';
			if ( $show_unit ) {
				echo '<span class="vst-tier-unit">' . esc_html( number_format_i18n( $unit, 2 ) . ' ' . $sym . ' / ' . __( 'adet', 'velocity-storefront' ) ) . '</span>';
			}
			if ( $show_save && $save > 0 ) {
				echo '<span class="vst-tier-save">' . esc_html( number_format_i18n( $save ) . ' ' . $sym . ' ' . __( 'kazanç', 'velocity-storefront' ) ) . '</span>';
			}
			echo '</span>';
			echo '<span class="vst-tier-price"><span class="vst-price-now">' . esc_html( number_format_i18n( $per_line ) . $sym ) . '</span>';
			if ( $show_compare && $compare > $per_line ) {
				echo '<span class="vst-price-old">' . esc_html( number_format_i18n( $compare ) . $sym ) . '</span>';
			}
			echo '</span></span>';
			if ( $gift ) {
				echo '<span class="vst-tier-gift">' . wp_kses_post( $gift->get_image( 'thumbnail' ) ) . '<span>' . esc_html( $gift->get_name() ) . ' <strong>' . esc_html__( 'HEDİYE!', 'velocity-storefront' ) . '</strong></span></span>';
			}
			echo '</label>';
		}
		echo '</div></div>';
	}

	/* ------------------------------------------------------------------ Cart */

	public function capture_tier( $cart_item_data, $product_id, $variation_id ) {
		if ( ! isset( $_POST['vst_tier'] ) || '' === $_POST['vst_tier'] ) { // phpcs:ignore WordPress.Security.NonceVerification
			return $cart_item_data;
		}
		$idx    = intval( wp_unslash( $_POST['vst_tier'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
		$bundle = $this->get_bundle( $product_id );
		if ( empty( $bundle['enabled'] ) || empty( $bundle['tiers'][ $idx ] ) ) {
			return $cart_item_data;
		}
		$t                          = $bundle['tiers'][ $idx ];
		$cart_item_data['vst_tier'] = array(
			'qty'   => $t['qty'],
			'price' => $t['price'],
			'gift'  => $t['gift'],
			'idx'   => $idx,
		);
		// Farklı kademe = ayrı satır.
		$cart_item_data['vst_tier_key'] = 'vst' . $idx . '_' . $product_id;
		return $cart_item_data;
	}

	/** Min-adet N>1 olan (paket/hediye OLMAYAN) sepet satırlarının adedini N'in katına YUKARI sabitle. */
	public function snap_min_qty( $cart ) {
		if ( is_admin() && ! defined( 'DOING_AJAX' ) ) {
			return;
		}
		foreach ( $cart->get_cart() as $key => $item ) {
			if ( ! empty( $item['vst_tier'] ) || ! empty( $item['vst_gift_for'] ) ) {
				continue; // paket/hediye satırı adedi zaten sabit (lock_bundle_qty + apply_prices)
			}
			$pid = ! empty( $item['product_id'] ) ? (int) $item['product_id'] : 0;
			$min = $pid ? $this->get_min_qty( $pid ) : 1;
			if ( $min > 1 ) {
				$qty  = (int) $item['quantity'];
				$snap = max( $min, (int) ceil( $qty / $min ) * $min );
				if ( $snap !== $qty && isset( $cart->cart_contents[ $key ] ) ) {
					$cart->cart_contents[ $key ]['quantity'] = $snap; // doğrudan yaz — recalc bu kanca içinde zaten sürüyor
				}
			}
		}
	}

	public function apply_prices( $cart ) {
		if ( is_admin() && ! defined( 'DOING_AJAX' ) ) {
			return;
		}
		foreach ( $cart->get_cart() as $key => $item ) {
			if ( ! empty( $item['vst_tier'] ) && $item['vst_tier']['qty'] > 0 ) {
				$qty = (int) $item['vst_tier']['qty'];
				// Paket adedi SABİT: müşteri sepette adedi değiştirse bile paket adedine geri sabitle
				// (yoksa birim×adet ile paket fiyatının ALTINA düşürebilirdi). Doğrudan yaz — recalc tetikleme.
				if ( isset( $cart->cart_contents[ $key ] ) && (int) $item['quantity'] !== $qty ) {
					$cart->cart_contents[ $key ]['quantity'] = $qty;
				}
				// Paket fiyatı TOPLAM; birim fiyat = toplam / adet.
				$item['data']->set_price( $item['vst_tier']['price'] / $qty );
			}
			if ( ! empty( $item['vst_gift_for'] ) ) {
				$item['data']->set_price( 0 );
			}
		}
	}

	/** Paket/hediye satırının adet hücresini düzenlenemez yap (sepette adet oynatılamaz). */
	public function lock_bundle_qty( $html, $cart_item_key, $cart_item ) {
		if ( ! empty( $cart_item['vst_tier'] ) ) {
			return '<span class="vst-locked-qty">' . esc_html( (int) $cart_item['vst_tier']['qty'] ) . '</span>';
		}
		if ( ! empty( $cart_item['vst_gift_for'] ) ) {
			return '<span class="vst-locked-qty">' . esc_html( (int) $cart_item['quantity'] ) . '</span>';
		}
		return $html;
	}

	public function maybe_add_gift( $cart_item_key, $product_id, $quantity, $variation_id, $variation, $cart_item_data ) {
		if ( self::$adding_gift || empty( $cart_item_data['vst_tier']['gift'] ) ) {
			return;
		}
		$gift_id = intval( $cart_item_data['vst_tier']['gift'] );
		if ( ! $gift_id || ! wc_get_product( $gift_id ) ) {
			return;
		}
		// Bu satır için hediye zaten varsa tekrar ekleme.
		foreach ( WC()->cart->get_cart() as $ci ) {
			if ( ! empty( $ci['vst_gift_for'] ) && $ci['vst_gift_for'] === $cart_item_key ) {
				return;
			}
		}
		self::$adding_gift = true;
		WC()->cart->add_to_cart( $gift_id, 1, 0, array(), array( 'vst_gift_for' => $cart_item_key ) );
		self::$adding_gift = false;
	}

	public function cart_item_meta( $data, $cart_item ) {
		if ( ! empty( $cart_item['vst_tier'] ) ) {
			$data[] = array(
				'name'  => __( 'Paket', 'velocity-storefront' ),
				'value' => sprintf( '%d %s', $cart_item['vst_tier']['qty'], __( 'adet', 'velocity-storefront' ) ),
			);
		}
		if ( ! empty( $cart_item['vst_gift_for'] ) ) {
			$data[] = array(
				'name'  => __( 'Hediye', 'velocity-storefront' ),
				'value' => __( 'Ücretsiz', 'velocity-storefront' ),
			);
		}
		return $data;
	}

	/* ------------------------------------------------------------------ Min qty */

	public function min_qty_input( $args, $product ) {
		if ( ! $product instanceof WC_Product ) {
			return $args;
		}
		$min = $this->get_min_qty( $product->get_id() );
		if ( $min > 1 ) {
			// Adet Artış Miktarı: min + step = artış → müşteri N'in katları alır, kutu N'den başlar.
			$args['min_value']   = $min;
			$args['step']        = $min;
			$args['input_value'] = max( $min, isset( $args['input_value'] ) ? $args['input_value'] : $min );
		}
		return $args;
	}

	public function min_qty_validate( $passed, $product_id, $quantity ) {
		$min = $this->get_min_qty( $product_id );
		if ( $quantity < $min ) {
			/* translators: %d: minimum adet */
			wc_add_notice( sprintf( __( 'Bu ürün için en az %d adet almalısınız.', 'velocity-storefront' ), $min ), 'error' );
			return false;
		}
		return $passed;
	}

	/**
	 * Sepet sayfasında adet güncelleme: min-adetli üründe min'in altı ya da min'in katı olmayan adet açık hata
	 * mesajıyla reddedilir (Pivomart sözleşmesi §4; sessiz düzeltme snap_min_qty'de kalır). Paket/hediye satırı hariç.
	 */
	public function min_qty_validate_update( $passed, $cart_item_key, $values, $quantity ) {
		if ( ! $passed || ! empty( $values['vst_tier'] ) || ! empty( $values['vst_gift_for'] ) || (int) $quantity <= 0 ) {
			return $passed; // 0 = satırı sil; ona karışma
		}
		$min = $this->get_min_qty( (int) ( $values['product_id'] ?? 0 ) );
		if ( $min > 1 && ( (int) $quantity < $min || 0 !== (int) $quantity % $min ) ) {
			/* translators: %d: minimum adet */
			wc_add_notice( sprintf( __( 'Bu ürün %d adet ve katları halinde satılır.', 'velocity-storefront' ), $min ), 'error' );
			return false;
		}
		return $passed;
	}

	/**
	 * Loop (kategori/arama/vitrin) "Sepete Ekle" AJAX butonu: min-adet>1 ürünlerde eklenecek miktarı min'e
	 * çeker → min_qty_validate loop'tan da geçer, tek tıkla min adet sepete eklenir. Basit ürün değişmez.
	 * Kademeli fiyat kademe SEÇİMİ gerektirir → o müşteri detay sayfasında seçer; loop temel fiyattan ekler.
	 */
	public function loop_add_to_cart_args( $args, $product ) {
		// $args['quantity'] şablonda data-quantity olarak basılır → AJAX ekleme min adet POST'lar. Ayrıca
		// data-quantity ATTRIBUTE'u eklemeyiz (şablon zaten basar; çift-attribute olurdu).
		if ( $product instanceof WC_Product && $this->get_min_qty( $product->get_id() ) > 1 ) {
			$args['quantity'] = $this->get_min_qty( $product->get_id() );
		}
		return $args;
	}

	/**
	 * JS KAPALI yol: standart loop butonunun href'i "?add-to-cart=ID" (adet yok) → min-adetli üründe
	 * sunucu qty=1 ekler ve min_qty_validate reddeder. Bu yüzden min-adetli üründe href'e "&quantity=min"
	 * ekleriz (WC GET add-to-cart handler'ı quantity parametresini okur). JS açıkken AJAX zaten data-quantity kullanır.
	 */
	public function loop_min_qty_href( $html, $product ) {
		if ( ! $product instanceof WC_Product ) {
			return $html;
		}
		$min = $this->get_min_qty( $product->get_id() );
		if ( $min > 1 && false !== strpos( $html, 'add-to-cart=' ) ) {
			$url  = add_query_arg( 'quantity', $min, $product->add_to_cart_url() );
			$html = preg_replace( '/href="[^"]*"/', 'href="' . esc_url( $url ) . '"', $html, 1 );
		}
		return $html;
	}

	/* ------------------------------------------------------------------ Admin metabox */

	public function add_metabox() {
		add_meta_box( 'vst_bundle', __( 'Velocity: Adet Paketi & Min. Adet', 'velocity-storefront' ), array( $this, 'render_metabox' ), 'product', 'normal', 'default' );
	}

	/**
	 * SALT-OKUNUR görünüm. Kaynak = pivoxml (REST push). Buradan düzenleme YOK: eski düzenlenebilir metabox
	 * her ürün "Güncelle"sinde _vst_bundle'ı formdan yeniden yazıp pivoxml'in gönderdiğini EZİYORDU (kaldırıldı).
	 */
	public function render_metabox( $post ) {
		$bundle = $this->get_bundle( $post->ID );
		$min    = intval( get_post_meta( $post->ID, self::META_MIN_QTY, true ) );
		$tiers  = $bundle['tiers'];
		$sym    = get_woocommerce_currency_symbol();
		echo '<p class="description" style="margin-top:0">' . esc_html__( 'Bu ayarlar pivoxml panelinden yönetilir; buradan düzenlenmez (ürünü kaydetmek bu değerleri değiştirmez).', 'velocity-storefront' ) . '</p>';
		echo '<p><strong>' . esc_html__( 'Adet paketi teklifi:', 'velocity-storefront' ) . '</strong> ' . ( $bundle['enabled'] ? esc_html__( 'Açık', 'velocity-storefront' ) : esc_html__( 'Kapalı', 'velocity-storefront' ) ) . '</p>';
		if ( $bundle['heading'] ) {
			echo '<p><strong>' . esc_html__( 'Başlık:', 'velocity-storefront' ) . '</strong> ' . esc_html( $bundle['heading'] ) . '</p>';
		}
		if ( ! empty( $tiers ) ) {
			echo '<table class="widefat striped" style="max-width:640px"><thead><tr><th>' . esc_html__( 'Adet', 'velocity-storefront' ) . '</th><th>' . esc_html__( 'Paket Fiyatı', 'velocity-storefront' ) . '</th><th>' . esc_html__( 'Eski Fiyat', 'velocity-storefront' ) . '</th><th>' . esc_html__( 'Rozet', 'velocity-storefront' ) . '</th></tr></thead><tbody>';
			foreach ( $tiers as $t ) {
				printf(
					'<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>',
					esc_html( $t['qty'] ),
					esc_html( number_format_i18n( (float) $t['price'], 2 ) . ' ' . $sym ),
					$t['compare'] > 0 ? esc_html( number_format_i18n( (float) $t['compare'], 2 ) . ' ' . $sym ) : '—',
					esc_html( $t['badge'] ? $t['badge'] : '—' )
				);
			}
			echo '</tbody></table>';
		}
		echo '<p><strong>' . esc_html__( 'Minimum sepet adedi:', 'velocity-storefront' ) . '</strong> ' . esc_html( $min > 1 ? (string) $min : __( 'sınır yok', 'velocity-storefront' ) ) . '</p>';
	}

	/* ------------------------------------------------------------------ REST */

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/products/(?P<id>\d+)/bundle',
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

	public function rest_get( WP_REST_Request $r ) {
		$id = (int) $r['id'];
		return rest_ensure_response(
			array(
				'bundle'  => $this->get_bundle( $id ),
				'min_qty' => $this->get_min_qty( $id ),
			)
		);
	}

	public function rest_set( WP_REST_Request $r ) {
		$id = (int) $r['id'];
		if ( ! get_post( $id ) ) {
			return new WP_Error( 'vst_no_product', 'Ürün bulunamadı', array( 'status' => 404 ) );
		}
		$bundle = $r->get_param( 'bundle' );
		if ( is_array( $bundle ) ) {
			$tiers = array();
			foreach ( (array) ( $bundle['tiers'] ?? array() ) as $t ) {
				$q = intval( $t['qty'] ?? 0 );
				if ( $q < 1 ) {
					continue;
				}
				$tiers[] = array(
					'qty'     => $q,
					'price'   => floatval( $t['price'] ?? 0 ),
					'compare' => floatval( $t['compare'] ?? 0 ),
					'badge'   => sanitize_text_field( (string) ( $t['badge'] ?? '' ) ),
					'gift'    => intval( $t['gift'] ?? 0 ),
				);
			}
			update_post_meta(
				$id,
				self::META_BUNDLE,
				// JSON_UNESCAPED_UNICODE: Türkçe karakterleri ham UTF-8 sakla (yoksa \uXXXX escape'i
				// WP'nin wp_unslash'ında ters-eğik-çizgiyi kaybedip "u00f6" gibi bozuluyor).
				wp_json_encode(
					array(
						'enabled' => ! empty( $bundle['enabled'] ),
						'heading' => sanitize_text_field( (string) ( $bundle['heading'] ?? '' ) ),
						'tiers'   => $tiers,
					),
					JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
				)
			);
		}
		if ( null !== $r->get_param( 'min_qty' ) ) {
			update_post_meta( $id, self::META_MIN_QTY, max( 1, intval( $r->get_param( 'min_qty' ) ) ) );
		}
		VST_Cache::purge_post( $id ); // SaaS push → ürün sayfası cache'ini temizle
		return rest_ensure_response( array( 'ok' => true ) );
	}
}

/**
 * Tema (velocity-theme) için: ürünün etkin min-adet = adet-artış adımı (N). Yoksa 1.
 * Tema sepet/offcanvas/checkout qty inputlarına min/step basmak için çağırır (function_exists ile korumalı).
 */
if ( ! function_exists( 'vst_min_qty' ) ) {
	function vst_min_qty( $product_id ) {
		$p = VST_Plugin::instance();
		return ( $p && ! empty( $p->bundle ) ) ? (int) $p->bundle->get_min_qty( (int) $product_id ) : 1;
	}
}
