<?php
/**
 * Elementor widget'ı: "Mağaza Sayfası Öğesi" (velocity-archive-part).
 *
 * Theme Builder mağaza / kategori sayfası şablonunun yapı taşı: başlık, açıklama, ürün listesi (sonuç sayısı +
 * sıralama + kartlar + sayfalama) ve filtreler (Velocity temasının kenar çubuğu). Ürün listesi WooCommerce'in ANA
 * sorgusunu döngüler → kategori, arama, filtre ve sıralama parametreleri aynen geçerli. Parçalar Velocity temasının
 * AJAX gezinme bölgelerini (`data-vt-shop-region`) işaretler → filtre/sıralama/sayfalama sayfa yenilenmeden çalışır.
 * Editörde örnek ürünlerle önizlenir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Archive_Part
 */
class VST_Widget_Archive_Part extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-archive-part';
	}

	public function get_title() {
		return __( 'Mağaza Sayfası Öğesi', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-archive-posts';
	}

	public function get_keywords() {
		return array( 'velocity', 'mağaza', 'shop', 'kategori', 'arşiv', 'archive', 'ürünler', 'filtre', 'şablon' );
	}

	private static function parts() {
		return array(
			'products'    => __( 'Ürün listesi (sıralama + sayfalama)', 'velocity-storefront' ),
			'filters'     => __( 'Filtreler (kenar çubuğu)', 'velocity-storefront' ),
			'title'       => __( 'Sayfa başlığı', 'velocity-storefront' ),
			'description' => __( 'Kategori açıklaması', 'velocity-storefront' ),
			'breadcrumb'  => __( 'Sayfa yolu (breadcrumb)', 'velocity-storefront' ),
		);
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Mağaza Sayfası Öğesi', 'velocity-storefront' ) ) );
		$this->add_control( 'part', array(
			'label'       => __( 'Öğe', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::SELECT,
			'options'     => self::parts(),
			'default'     => 'products',
			'description' => __( 'Yalnız Theme Builder mağaza sayfası şablonunda (Velocity > Theme Builder) anlamlıdır.', 'velocity-storefront' ),
		) );
		$this->end_controls_section();
	}

	private function is_archive() {
		return function_exists( 'is_shop' ) && ( is_shop() || is_product_taxonomy() );
	}

	protected function render() {
		if ( ! function_exists( 'woocommerce_product_loop' ) ) {
			return;
		}
		$s    = $this->get_settings_for_display();
		$part = isset( $s['part'] ) ? (string) $s['part'] : 'products';
		$live = $this->is_archive();
		if ( ! $live && ! $this->vst_is_editor() ) {
			return;
		}

		switch ( $part ) {
			case 'title':
				// AJAX gezinmede kategori değişince başlık da yenilensin → kendi bölgesi.
				echo '<div class="vst-ap-title" data-vt-shop-region="title"><h1 class="woocommerce-products-header__title page-title">'
					. esc_html( $live ? woocommerce_page_title( false ) : __( 'Kategori Adı', 'velocity-storefront' ) ) . '</h1></div>';
				break;

			case 'description':
				echo '<div class="vst-ap-desc" data-vt-shop-region="desc">';
				if ( $live ) {
					woocommerce_taxonomy_archive_description();
					woocommerce_product_archive_description();
				} else {
					$this->vst_editor_note( __( 'Kategori açıklaması burada görünür.', 'velocity-storefront' ) );
				}
				echo '</div>';
				break;

			case 'breadcrumb':
				echo '<div data-vt-shop-region="crumbs">';
				woocommerce_breadcrumb();
				echo '</div>';
				break;

			case 'filters':
				// Mobilde Velocity temasının "Filtreler" çekmecesi olarak açılır (perde + sol panel).
				echo '<div class="vt-tb-filters">';
				if ( locate_template( 'sidebar-shop.php' ) && function_exists( 'vt_shop_extra_filters' ) ) {
					echo '<div class="vt-filters-overlay"></div>';
					get_sidebar( 'shop' );
				} elseif ( is_active_sidebar( 'shop-sidebar' ) ) {
					echo '<aside class="vt-shop-sidebar" data-vt-shop-region="filters">';
					dynamic_sidebar( 'shop-sidebar' );
					echo '</aside>';
				} else {
					$this->vst_editor_note( __( 'Filtreler Velocity teması (≥1.9.0) ya da “shop-sidebar” widget alanı ile çalışır.', 'velocity-storefront' ) );
				}
				echo '</div>';
				break;

			case 'products':
			default:
				echo '<div class="vst-ap-products woocommerce" data-vt-shop-region="results">';
				if ( $live ) {
					$this->loop();
				} else {
					// Editör önizlemesi: ana sorgu bir ürün arşivi değil → örnek ürünler.
					echo do_shortcode( '[products limit="8" paginate="false"]' ); // phpcs:ignore WordPress.Security.EscapeOutput
				}
				echo '</div>';
				break;
		}
	}

	/** WooCommerce archive-product.php'nin döngü kısmı (araç çubuğu + kartlar + sayfalama / boş durum). */
	private function loop() {
		// Velocity teması kategori açıklamasını sayfalamanın altına basar; şablonda ayrı "Kategori açıklaması" parçası
		// olduğundan burada çift basılmasın.
		$desc = has_action( 'woocommerce_after_shop_loop', 'vt_archive_description_after' );
		if ( false !== $desc ) {
			remove_action( 'woocommerce_after_shop_loop', 'vt_archive_description_after', $desc );
		}
		if ( woocommerce_product_loop() ) {
			do_action( 'woocommerce_before_shop_loop' );
			woocommerce_product_loop_start();
			if ( wc_get_loop_prop( 'total' ) ) {
				while ( have_posts() ) {
					the_post();
					do_action( 'woocommerce_shop_loop' );
					wc_get_template_part( 'content', 'product' );
				}
			}
			woocommerce_product_loop_end();
			do_action( 'woocommerce_after_shop_loop' );
		} else {
			do_action( 'woocommerce_no_products_found' );
		}
		wp_reset_postdata();
		if ( false !== $desc ) {
			add_action( 'woocommerce_after_shop_loop', 'vt_archive_description_after', $desc );
		}
	}
}
