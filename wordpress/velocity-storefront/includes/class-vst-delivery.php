<?php
/**
 * "Tahmini Teslimat Süresi" — TEMA BAĞIMSIZ (eklentide). Shortcode [velocity_teslimat] + ürün
 * sayfasına otomatik ekleme. Değer ürünün `_vt_delivery_days` meta'sından okunur (SaaS yayınında
 * tedarikçi ort. teslim + ürüne özel ek gün olarak yazılır); meta yoksa panelden verilen "yedek gün".
 * Gösterilecek METİN (şablon) PANELDEN değiştirilebilir (vst_settings['delivery']['template'] + {gun}).
 *
 * velocity-theme kendi tahmini teslimatını basıyorsa (inc/product.php) otomatik-ekleme ÇİFT olmasın
 * diye atlanır; kısa kod istenirse yine de her yerde çalışır.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Delivery
 */
class VST_Delivery {

	/** Panelden değiştirilmezse kullanılan varsayılan şablon. {gun} = tahmini gün sayısı. */
	const DEFAULT_TEMPLATE = 'Tahmini teslimat: {gun} iş günü içinde kargoda';

	public function hooks() {
		add_shortcode( 'velocity_teslimat', array( $this, 'shortcode' ) );
		add_shortcode( 'vst_teslimat', array( $this, 'shortcode' ) ); // takma ad
		add_action( 'wp_enqueue_scripts', array( $this, 'assets' ) );
		// Fiyat/stok yakınına ekle. velocity-theme kendi tahmini teslimatını bastıysa auto atlanır.
		add_action( 'woocommerce_single_product_summary', array( $this, 'auto_render' ), 25 );
	}

	/** vst_settings['delivery'] yapılandırması (varsayılanlarla). */
	private function conf() {
		$s = get_option( 'vst_settings', array() );
		$d = ( is_array( $s ) && isset( $s['delivery'] ) && is_array( $s['delivery'] ) ) ? $s['delivery'] : array();
		return array(
			'enabled'  => ! isset( $d['enabled'] ) || ! empty( $d['enabled'] ),
			'auto'     => ! isset( $d['auto'] ) || ! empty( $d['auto'] ),
			'template' => ( isset( $d['template'] ) && '' !== trim( (string) $d['template'] ) ) ? (string) $d['template'] : self::DEFAULT_TEMPLATE,
			'fallback' => isset( $d['fallback'] ) ? max( 0, (int) $d['fallback'] ) : 0,
		);
	}

	/** Ürün için tahmini gün: önce _vt_delivery_days meta'sı, yoksa panel "yedek gün". 0 → gösterme. */
	private function days_for( $product ) {
		$days = (int) $product->get_meta( '_vt_delivery_days' );
		if ( $days <= 0 ) {
			$days = $this->conf()['fallback'];
		}
		return max( 0, $days );
	}

	/** Verilen ürün için tahmini teslimat satırını döndür (HTML). */
	public function render_for( $product ) {
		if ( ! $product instanceof WC_Product ) {
			return '';
		}
		$c = $this->conf();
		if ( ! $c['enabled'] ) {
			return '';
		}
		$days = $this->days_for( $product );
		if ( $days <= 0 ) {
			return '';
		}
		$text = str_replace( '{gun}', (string) $days, $c['template'] );
		$text = (string) apply_filters( 'vst_delivery_text', $text, $product, $days );

		$svg = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
			. '<path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg>';
		// Ücretsiz kargolu üründe satıra "· Ücretsiz Kargo" eklenir (modül açıksa = sepette gerçekten 0). Rozet aynı ürün
		// için zaten basıldıysa (ürün özeti kancası) tekrar yazılmaz; Elementor şablonunda kanca çalışmaz → kısa kod söyler.
		$free = '';
		if ( class_exists( 'VST_Free_Shipping' ) && class_exists( 'VST_Modules' ) && VST_Modules::on( 'free_shipping' )
			&& VST_Free_Shipping::is_free( $product ) && ! VST_Free_Shipping::badged( $product->get_id() ) ) {
			$free = '<span class="vst-teslimat-free">' . esc_html__( 'Ücretsiz Kargo', 'velocity-storefront' ) . '</span>';
		}
		return '<div class="vst-teslimat">' . $svg . '<span>' . esc_html( $text ) . '</span>' . $free . '</div>';
	}

	/** Shortcode: [velocity_teslimat id="123"] — id verilmezse geçerli/queried ürün. */
	public function shortcode( $atts ) {
		$atts    = shortcode_atts( array( 'id' => 0 ), $atts, 'velocity_teslimat' );
		$pid     = intval( $atts['id'] );
		$product = null;
		if ( $pid ) {
			$product = wc_get_product( $pid );
		} elseif ( function_exists( 'is_product' ) && is_product() ) {
			$product = wc_get_product( get_queried_object_id() );
		} elseif ( get_the_ID() ) {
			$product = wc_get_product( get_the_ID() );
		}
		return $product ? $this->render_for( $product ) : '';
	}

	/** Ürün sayfası otomatik ekleme (velocity-theme kendi bastıysa atla → çift render önle). */
	public function auto_render() {
		if ( function_exists( 'vt_header' ) ) {
			return; // velocity-theme tahmini teslimatı kendi basıyor
		}
		$c = $this->conf();
		if ( ! $c['enabled'] || ! $c['auto'] ) {
			return;
		}
		global $product;
		if ( $product instanceof WC_Product ) {
			echo $this->render_for( $product ); // phpcs:ignore WordPress.Security.EscapeOutput -- render_for kaçışlı.
		}
	}

	/** Tema-bağımsız stil (satır içi; harici dosya yok). Yalnız frontend. */
	public function assets() {
		if ( is_admin() ) {
			return;
		}
		$css = '.vst-teslimat{display:flex;align-items:center;gap:8px;margin:12px 0;padding:9px 12px;border:1px solid #e5e7eb;'
			. 'border-radius:10px;background:#f8fafc;font-size:13.5px;font-weight:600;color:#0f766e;line-height:1.3}'
			. '.vst-teslimat svg{flex:0 0 auto;color:#0f766e}'
			. '.vst-teslimat-free{margin-left:auto;padding:2px 9px;border-radius:999px;background:#e8f7ee;color:#137a3c;font-size:12.5px;white-space:nowrap}';
		wp_register_style( 'vst-teslimat', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-teslimat' );
		wp_add_inline_style( 'vst-teslimat', $css );
	}
}
