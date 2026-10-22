<?php
/**
 * Ürün bazlı Ücretsiz Kargo (pivoxml ürün kartı → Woo meta `_vst_free_shipping` = yes/no).
 *
 * Sepette en az bir ücretsiz kargolu ürün varsa o siparişin kargosu ücretsizdir (sepetteki diğer ürünlerden bağımsız).
 * Uygulama: `woocommerce_package_rates` sonunda mevcut kargo yöntemlerinin ÜCRETİ sıfırlanır — yöntemler silinmez,
 * id'leri/etiketleri korunur; böylece kargo firması seçen eklentiler (Hezarfen vb.) ve checkout alanları bozulmaz.
 * Klasik ve blok (Store API) checkout aynı filtreden geçer.
 *
 * @package VelocityStorefront
 */

defined( 'ABSPATH' ) || exit;

class VST_Free_Shipping {

	const META = '_vst_free_shipping';

	/** Bu istekte rozeti basılmış ürün id'leri (teslimat satırı aynı bilgiyi ikinci kez yazmasın). */
	private static $badged = array();

	/** Rozet bu ürün için zaten basıldı mı? */
	public static function badged( $product_id ) {
		return isset( self::$badged[ (int) $product_id ] );
	}

	public static function hooks() {
		// Tema/diğer eklentilerin oranları belirlemesinden SONRA (velocity-theme 100'de ücretsiz-varsa-yalnız-ücretsiz uygular).
		add_filter( 'woocommerce_package_rates', array( __CLASS__, 'zero_rates' ), 200, 2 );
		add_action( 'woocommerce_single_product_summary', array( __CLASS__, 'badge' ), 11 );
		// WoodMart ürün etiketleri (görselin üstü: Yeni/İndirim/Tükendi…) → "Ücretsiz Kargo" etiketi; liste + ürün sayfası.
		add_filter( 'woodmart_product_label_output', array( __CLASS__, 'woodmart_label' ), 20 );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'label_css' ) );
		// Tema "ücretsiz kargoya X TL kaldı" çubukları ara toplama bakar, kargo ücretine değil → ücretsiz kargolu
		// ürün sepetteyse çubuk "kazanıldı" (%100) göstersin.
		// WoodMart (7.1+): resmi eşik filtresi + yedek olarak ayar filtresi (bazı hesaplama modlarında eşik filtresi atlanıyor).
		add_filter( 'woodmart_shipping_progress_bar_amount', array( __CLASS__, 'bar_limit' ), 99 );
		add_filter( 'woodmart_option', array( __CLASS__, 'woodmart_option' ), 99, 2 );
		// velocity-theme (1.7.30+) sepet çubuğu.
		add_filter( 'vt_cart_free_shipping_unlocked', array( __CLASS__, 'unlocked' ), 10, 1 );
		// Sepet fragment'leri (yan sepet + çubuk) tarayıcıda sessionStorage'da sepet hash'iyle önbelleklenir; içerik aynı
		// kaldıkça eski HTML geri basılır ("önce ücretsiz, sonra X TL kaldı"). Ücretsiz kargo durumu + eklenti sürümü
		// hash'e katılır → bayrak değişince/eklenti güncellenince eski önbellek geçersiz olur.
		add_filter( 'woocommerce_cart_hash', array( __CLASS__, 'cart_hash' ), 99, 1 );
	}

	public static function cart_hash( $hash ) {
		if ( '' === (string) $hash ) {
			return $hash; // boş sepet: WC boş hash bekler
		}
		$ver = defined( 'VST_VERSION' ) ? VST_VERSION : '';
		return md5( $hash . '|vst-fs:' . ( self::cart_has_free() ? '1' : '0' ) . '|' . $ver );
	}

	/** Şu anki sepette ücretsiz kargolu ürün var mı? */
	public static function cart_has_free() {
		if ( ! did_action( 'wp_loaded' ) || ! function_exists( 'WC' ) || ! WC() || ! WC()->cart ) {
			return false;
		}
		return self::contents_have_free( WC()->cart->get_cart() );
	}

	/** Eşik: ücretsiz kargolu ürün varsa 0,01 (0 bazı temalarda çubuğu gizler; 0,01 her ara toplamda "kazanıldı"). */
	public static function bar_limit( $limit ) {
		return self::cart_has_free() ? 0.01 : $limit;
	}

	public static function woodmart_option( $value, $slug = '' ) {
		if ( 'shipping_progress_bar_amount' !== $slug && 'shipping_progress_bar_calculation' !== $slug ) {
			return $value;
		}
		if ( ! self::cart_has_free() ) {
			return $value;
		}
		return 'shipping_progress_bar_calculation' === $slug ? 'custom' : 0.01;
	}

	public static function unlocked( $unlocked ) {
		return $unlocked || self::cart_has_free();
	}

	/** Ürün (varyasyonda üst ürün) ücretsiz kargolu mu? */
	public static function is_free( $product ) {
		if ( ! $product instanceof WC_Product ) {
			return false;
		}
		$v = $product->get_meta( self::META );
		if ( '' === $v && $product->get_parent_id() ) {
			$parent = wc_get_product( $product->get_parent_id() );
			$v      = $parent ? $parent->get_meta( self::META ) : '';
		}
		return in_array( $v, array( 'yes', '1', 1, true, 'true' ), true );
	}

	/** Paket/sepet içeriğinde ücretsiz kargolu ürün var mı? */
	public static function contents_have_free( $contents ) {
		foreach ( (array) $contents as $item ) {
			if ( isset( $item['data'] ) && self::is_free( $item['data'] ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Ücretsiz kargolu ürün içeren pakette tüm kargo ücretlerini sıfırla.
	 *
	 * @param WC_Shipping_Rate[] $rates
	 * @param array              $package
	 */
	public static function zero_rates( $rates, $package ) {
		if ( empty( $rates ) || ! is_array( $rates ) || ! self::contents_have_free( $package['contents'] ?? array() ) ) {
			return $rates;
		}
		foreach ( $rates as $rate ) {
			if ( ! $rate instanceof WC_Shipping_Rate ) {
				continue;
			}
			if ( (float) $rate->get_cost() > 0 ) {
				$rate->set_cost( 0 );
				$rate->set_taxes( array() );
				/* translators: kargo yöntemi adı */
				$rate->set_label( sprintf( __( '%s (Ücretsiz Kargo)', 'velocity-storefront' ), $rate->get_label() ) );
			}
		}
		return $rates;
	}

	/**
	 * WoodMart etiket listesine "Ücretsiz Kargo" ekler. Şekil sınıfı (wd-shape-*) mevcut etiketlerden kopyalanır, yoksa
	 * tema ayarından türetilir → diğer etiketlerle aynı görünür; yalnız rengi yeşil.
	 *
	 * @param string[] $labels
	 */
	public static function woodmart_label( $labels ) {
		global $product;
		if ( ! is_array( $labels ) || ! $product instanceof WC_Product || ! self::is_free( $product )
			|| ! apply_filters( 'vst_free_shipping_label', true, $product ) ) {
			return $labels;
		}
		$shape = '';
		foreach ( $labels as $l ) {
			if ( preg_match( '/\bwd-shape-[a-z0-9-]+/', (string) $l, $m ) ) {
				$shape = $m[0];
				break;
			}
		}
		if ( '' === $shape && function_exists( 'woodmart_get_opt' ) ) {
			$opt   = (string) woodmart_get_opt( 'label_shape' );
			$shape = '' !== $opt ? 'wd-shape-' . str_replace( 'rounded', 'round', $opt ) : '';
		}
		$labels[] = '<span class="vst-free-shipping-label product-label ' . esc_attr( $shape ) . '">' . esc_html__( 'Ücretsiz Kargo', 'velocity-storefront' ) . '</span>';
		return $labels;
	}

	/** Etiket rengi (yalnız WoodMart; satır içi, harici dosya yok). */
	public static function label_css() {
		if ( is_admin() || 'woodmart' !== get_template() ) {
			return;
		}
		wp_register_style( 'vst-free-shipping-label', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-free-shipping-label' );
		wp_add_inline_style( 'vst-free-shipping-label', '.product-label.vst-free-shipping-label{background-color:#16a34a;color:#fff}'
			. '.product-label.wd-shape-round-sm{border-radius:12px;padding:5px;font-weight:600}' );
	}

	/** Ürün sayfasında fiyatın altında küçük "Ücretsiz Kargo" rozeti (dış boşluk yok; tema/Elementor verir). */
	public static function badge() {
		global $product;
		if ( ! $product instanceof WC_Product || ! self::is_free( $product ) ) {
			return;
		}
		echo '<div class="vst-free-shipping-badge" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#e8f7ee;color:#137a3c;font-size:13px;font-weight:600;line-height:1.4">'
			. '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>'
			. esc_html__( 'Ücretsiz Kargo', 'velocity-storefront' ) . '</div>';
		self::$badged[ $product->get_id() ] = true;
	}
}
