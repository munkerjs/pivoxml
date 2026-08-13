<?php
/**
 * Sağdan açılan sepet (offcanvas / side-cart) — WoodMart tarzı. Sepete eklenince kayarak açılır.
 *
 * WooCommerce mini-cart'ı bir drawer içinde render eder; AJAX sepete-ekleme sonrası
 * `woocommerce_add_to_cart_fragments` ile header sepet sayacı + drawer içeriği tazelenir.
 * Tekil ürün formu storefront.js tarafından AJAX'a çevrilir → sayfa yenilenmeden drawer açılır.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_SideCart
 */
class VST_SideCart {

	public function hooks() {
		add_action( 'wp_footer', array( $this, 'render_drawer' ) );
		add_filter( 'woocommerce_add_to_cart_fragments', array( $this, 'fragments' ) );
		// Arşiv/kategori sayfalarında AJAX sepete-ekle açık olsun (drawer'ın anlamı bu).
		add_filter( 'pre_option_woocommerce_enable_ajax_add_to_cart', array( $this, 'force_ajax_add' ) );
	}

	/**
	 * Arşivde AJAX sepete-ekle açık olsun (drawer'ın anlamı bu). İki sınır:
	 *  - YÖNETİMDE zorlamayız: yoksa WooCommerce > Ayarlar > Ürünler'deki kutu hep işaretli görünür,
	 *    satıcı kapatsa bile geri gelirdi (yalan söyleyen arayüz).
	 *  - Velocity teması aktifken sepeti tema yönetir; filtreyi de ona bırakırız.
	 */
	public function force_ajax_add( $value ) {
		if ( is_admin() || $this->theme_owns_cart() ) {
			return $value;
		}
		return 'yes';
	}

	/** Velocity TEMASI aktifse sağdan sepeti tema sağlar → eklenti render/fragment eklemez.
	 *  (hooks() plugins_loaded'da çalışır, tema functions.php ondan SONRA yüklenir — bu yüzden
	 *  kontrol hook BAĞLAMADA değil, callback İÇİNDE yapılır.) */
	private function theme_owns_cart() {
		// Velocity teması aktifse ya da eklenti chrome'u kapalıysa (varsayılan) sepet drawer'ı temaya/WooCommerce'e bırakılır.
		return function_exists( 'vt_header' ) || ! VST_Plugin::storefront_chrome_enabled();
	}

	public function render_drawer() {
		if ( $this->theme_owns_cart() || ! class_exists( 'WooCommerce' ) || is_admin() ) {
			return;
		}
		// Perde görünürlüğü CSS'te body.vst-cart-open ile yönetilir; `hidden` KULLANILMAZ
		// (JS geri koymayı unutunca saydam katman siteyi tıklanamaz yapıyordu).
		echo '<div class="vst-cart-overlay"></div>';
		echo '<aside class="vst-cart-drawer" aria-hidden="true" aria-label="' . esc_attr__( 'Sepetim', 'velocity-storefront' ) . '">';
		echo '<div class="vst-cart-head"><span>' . esc_html__( 'Sepetim', 'velocity-storefront' ) . '</span>';
		echo '<button type="button" class="vst-cart-close" aria-label="' . esc_attr__( 'Kapat', 'velocity-storefront' ) . '"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>';
		echo '<div class="vst-cart-body">';
		woocommerce_mini_cart();
		echo '</div>';
		echo '</aside>';
	}

	/** AJAX sepete-ekle sonrası tazelenen parçalar: header sayacı + drawer gövdesi. */
	public function fragments( $fragments ) {
		if ( $this->theme_owns_cart() ) {
			return $fragments; // tema kendi fragment'larını ekliyor
		}
		$count = ( function_exists( 'WC' ) && WC()->cart ) ? WC()->cart->get_cart_contents_count() : 0;

		$fragments['span.vst-cart-count'] = '<span class="vst-ic-count vst-cart-count">' . esc_html( $count ) . '</span>';

		ob_start();
		echo '<div class="vst-cart-body">';
		woocommerce_mini_cart();
		echo '</div>';
		$fragments['div.vst-cart-body'] = ob_get_clean();

		return $fragments;
	}
}
