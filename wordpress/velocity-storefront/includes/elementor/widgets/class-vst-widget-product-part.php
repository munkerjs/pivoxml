<?php
/**
 * Elementor widget'ı: "Ürün Sayfası Öğesi" (velocity-product-part).
 *
 * Theme Builder ürün sayfası şablonunun yapı taşı: galeri, başlık, puan, fiyat, kısa açıklama, sepete ekle, meta,
 * sekmeler, benzer/üst-satış ürünleri ya da tam özet. Her parça WooCommerce'in KENDİ şablon fonksiyonunu çağırır
 * (varyasyon seçimi, stok, adet, galeri yakınlaştırma aynen çalışır). "Eklenti ekleri" parçası özet kancasına
 * başka eklentilerin/temanın eklediklerini (teslimat süresi, adet paketi, favori/karşılaştır, hizmet kartları…)
 * WooCommerce'in varsayılan parçaları OLMADAN basar → granüler düzende o ekler kaybolmaz.
 * Editörde (şablon düzenlenirken) son yayınlanan ürünle örnek gösterilir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Product_Part
 */
class VST_Widget_Product_Part extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-product-part';
	}

	public function get_title() {
		return __( 'Ürün Sayfası Öğesi', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-single-product';
	}

	public function get_keywords() {
		return array( 'velocity', 'ürün', 'product', 'galeri', 'fiyat', 'sepete ekle', 'add to cart', 'sekme', 'tabs', 'şablon' );
	}

	/** WooCommerce'in özet kancasına bağlı VARSAYILAN parçaları (öncelikleriyle). */
	const SUMMARY_DEFAULTS = array(
		'woocommerce_template_single_title'       => 5,
		'woocommerce_template_single_rating'      => 10,
		'woocommerce_template_single_price'       => 10,
		'woocommerce_template_single_excerpt'     => 20,
		'woocommerce_template_single_add_to_cart' => 30,
		'woocommerce_template_single_meta'        => 40,
		'woocommerce_template_single_sharing'     => 50,
	);

	private static function parts() {
		return array(
			'gallery'     => __( 'Görsel galerisi', 'velocity-storefront' ),
			'title'       => __( 'Ürün adı', 'velocity-storefront' ),
			'rating'      => __( 'Puan', 'velocity-storefront' ),
			'price'       => __( 'Fiyat', 'velocity-storefront' ),
			'excerpt'     => __( 'Kısa açıklama', 'velocity-storefront' ),
			'add_to_cart' => __( 'Sepete ekle (varyasyon + adet)', 'velocity-storefront' ),
			'meta'        => __( 'Stok kodu / kategori / etiket', 'velocity-storefront' ),
			'extras'      => __( 'Eklenti ekleri (teslimat, paket, favori, hizmet kartları…)', 'velocity-storefront' ),
			'summary'     => __( 'Tam özet (başlık → sepete ekle → ekler)', 'velocity-storefront' ),
			'tabs'        => __( 'Sekmeler (açıklama / özellikler / yorumlar)', 'velocity-storefront' ),
			'upsells'     => __( 'Bunları da beğenebilirsiniz (üst satış)', 'velocity-storefront' ),
			'related'     => __( 'Benzer ürünler', 'velocity-storefront' ),
			'breadcrumb'  => __( 'Sayfa yolu (breadcrumb)', 'velocity-storefront' ),
		);
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Ürün Sayfası Öğesi', 'velocity-storefront' ) ) );
		$this->add_control( 'part', array(
			'label'       => __( 'Öğe', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::SELECT,
			'options'     => self::parts(),
			'default'     => 'summary',
			'description' => __( 'Yalnız Theme Builder ürün sayfası şablonunda (Velocity > Theme Builder) anlamlıdır.', 'velocity-storefront' ),
		) );
		$this->end_controls_section();
	}

	/** Ürün bağlamı: gerçek ürün sayfasında global ürün; editörde son yayınlanan ürün (örnek). */
	private function with_product( $cb ) {
		global $product, $post;
		if ( $product instanceof WC_Product && is_product() ) {
			$cb();
			return;
		}
		if ( ! $this->vst_is_editor() ) {
			return;
		}
		$ids = function_exists( 'wc_get_products' ) ? wc_get_products( array( 'limit' => 1, 'status' => 'publish', 'return' => 'ids' ) ) : array();
		if ( ! $ids ) {
			$this->vst_editor_note( __( 'Önizleme için yayında en az bir ürün olmalı.', 'velocity-storefront' ) );
			return;
		}
		$old_post    = $post;
		$old_product = $product;
		$post        = get_post( (int) $ids[0] ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride
		setup_postdata( $post );
		$product = wc_get_product( (int) $ids[0] ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride
		$cb();
		// Önce postdata, SONRA ürün: setup_postdata `the_post` tetikler → WooCommerce global $product'ı o yazıya göre
		// yeniden kurar/siler; ters sırada geri yüklenen ürün hemen ezilirdi.
		$post = $old_post; // phpcs:ignore WordPress.WP.GlobalVariablesOverride
		if ( $old_post ) {
			setup_postdata( $old_post );
		}
		$product = $old_product; // phpcs:ignore WordPress.WP.GlobalVariablesOverride
	}

	protected function render() {
		if ( ! function_exists( 'woocommerce_template_single_title' ) ) {
			return;
		}
		$s    = $this->get_settings_for_display();
		$part = isset( $s['part'] ) ? (string) $s['part'] : 'summary';
		$this->with_product( function () use ( $part ) {
			echo '<div class="vst-pp vst-pp--' . esc_attr( $part ) . '">';
			switch ( $part ) {
				case 'gallery':
					echo '<div class="vst-pp-gallery">';
					woocommerce_show_product_sale_flash();
					woocommerce_show_product_images();
					echo '</div>';
					break;
				case 'title':
					woocommerce_template_single_title();
					break;
				case 'rating':
					woocommerce_template_single_rating();
					break;
				case 'price':
					woocommerce_template_single_price();
					break;
				case 'excerpt':
					woocommerce_template_single_excerpt();
					break;
				case 'add_to_cart':
					woocommerce_template_single_add_to_cart();
					break;
				case 'meta':
					woocommerce_template_single_meta();
					break;
				case 'summary':
					echo '<div class="summary entry-summary">';
					do_action( 'woocommerce_single_product_summary' );
					echo '</div>';
					break;
				case 'extras':
					$this->summary_extras();
					break;
				case 'tabs':
					woocommerce_output_product_data_tabs();
					break;
				case 'upsells':
					woocommerce_upsell_display();
					break;
				case 'related':
					woocommerce_output_related_products();
					break;
				case 'breadcrumb':
					woocommerce_breadcrumb();
					break;
			}
			echo '</div>';
		} );
	}

	/** Özet kancasını WooCommerce varsayılanları OLMADAN çalıştır (yalnız tema/eklenti ekleri), sonra geri tak. */
	private function summary_extras() {
		global $wp_filter;
		$hook = 'woocommerce_single_product_summary';
		// Kancanın TAMAMI kopyalanıp sonra aynen geri konur: remove/add geri takılan varsayılanları öncelik grubunun
		// sonuna atar → aynı istekte sonra çalışan "Tam özet" parçasında sıra bozulurdu.
		$saved = isset( $wp_filter[ $hook ] ) ? clone $wp_filter[ $hook ] : null;
		foreach ( array_keys( self::SUMMARY_DEFAULTS ) as $fn ) {
			$at = has_action( $hook, $fn );
			if ( false !== $at ) {
				remove_action( $hook, $fn, $at );
			}
		}
		echo '<div class="summary entry-summary vst-pp-extras">';
		do_action( $hook );
		echo '</div>';
		if ( $saved ) {
			$wp_filter[ $hook ] = $saved; // phpcs:ignore WordPress.WP.GlobalVariablesOverride
		}
	}
}
