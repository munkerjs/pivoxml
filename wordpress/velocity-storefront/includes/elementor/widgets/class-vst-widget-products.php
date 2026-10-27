<?php
/**
 * Elementor widget'ı: "Ürün Vitrini" (velocity-products).
 *
 * Native, marka uyumlu ürün vitrini — kaynağa göre ürünleri carousel ya da ızgara olarak,
 * temanın kendi ürün kartı şablonuyla gösterir. Render mantığı VST_Carousel::showcase()'te
 * (shortcode ile PAYLAŞILIR); bu sınıf yalnız Elementor kontrol panelini + ayarları tanımlar.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Products
 */
class VST_Widget_Products extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-products';
	}

	public function get_title() {
		return __( 'Ürün Vitrini', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-products-grid';
	}

	public function get_keywords() {
		return array( 'velocity', 'ürün', 'product', 'vitrin', 'carousel', 'ızgara', 'grid', 'woocommerce' );
	}

	/** Frontend + editör önizlemesinde vitrin CSS/JS'i (handle'lar VST_Carousel'de kayıtlı). */
	public function get_style_depends() {
		return array( VST_Carousel::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Carousel::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Ürün Vitrini', 'velocity-storefront' ) )
		);

		$this->add_control(
			'title',
			array(
				'label'       => __( 'Başlık', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => __( 'Çok Satanlar', 'velocity-storefront' ),
				'placeholder' => __( 'Vitrin başlığı (boş bırakılabilir)', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'layout',
			array(
				'label'   => __( 'Düzen', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::CHOOSE,
				'options' => array(
					'carousel' => array(
						'title' => __( 'Carousel', 'velocity-storefront' ),
						'icon'  => 'eicon-slider-push',
					),
					'grid'     => array(
						'title' => __( 'Izgara', 'velocity-storefront' ),
						'icon'  => 'eicon-products-grid',
					),
				),
				'default' => 'carousel',
				'toggle'  => false,
			)
		);

		$this->add_control(
			'source',
			array(
				'label'   => __( 'Kaynak', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::SELECT,
				'options' => $this->vst_source_options(),
				'default' => 'best_selling',
			)
		);

		$this->add_control(
			'ids',
			array(
				'label'       => __( 'Ürün ID’leri', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '12, 44, 90',
				'description' => __( 'Yalnız “Belirli ürünler” kaynağında kullanılır (virgülle ayır).', 'velocity-storefront' ),
				'condition'   => array( 'source' => 'ids' ),
			)
		);

		$this->add_control(
			'category',
			array(
				'label'       => __( 'Kategori (slug)', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => 'lazer-toner, murekkep',
				'description' => __( 'Yalnız “Kategoriden” kaynağında kullanılır (virgülle birden çok).', 'velocity-storefront' ),
				'condition'   => array( 'source' => 'category' ),
			)
		);

		$this->add_control(
			'limit',
			array(
				'label'   => __( 'Ürün sayısı', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::NUMBER,
				'min'     => 1,
				'max'     => 48,
				'step'    => 1,
				'default' => 12,
			)
		);

		// Responsive: masaüstü/tablet/mobil sütun sayısı → --cols CSS değişkeni.
		// {{WRAPPER}} .vst-carousel seçicisi carousel.css'teki media varsayılanlarını (3/2) EZER
		// (daha yüksek özgüllük → widget değeri kazanır).
		$this->add_responsive_control(
			'columns',
			array(
				'label'           => __( 'Sütun sayısı', 'velocity-storefront' ),
				'type'            => \Elementor\Controls_Manager::NUMBER,
				'min'             => 1,
				'max'             => 8,
				'step'            => 1,
				'default'         => 6,
				'desktop_default' => 6,
				'tablet_default'  => 3,
				'mobile_default'  => 2,
				'selectors'       => array(
					'{{WRAPPER}} .vst-carousel' => '--cols: {{VALUE}};',
				),
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		if ( ! class_exists( 'VST_Carousel' ) ) {
			return;
		}
		$s = $this->get_settings_for_display();

		$ids = array();
		if ( ! empty( $s['ids'] ) ) {
			$ids = array_values( array_filter( array_map( 'absint', explode( ',', (string) $s['ids'] ) ) ) );
		}

		// showcase() tema ürün-kartı şablonundan güvenli HTML döndürür; wp_kses kartı bozar.
		echo VST_Carousel::showcase( // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
			array(
				'title'   => isset( $s['title'] ) ? (string) $s['title'] : '',
				'source'  => isset( $s['source'] ) ? (string) $s['source'] : 'best_selling',
				'ids'      => $ids,
				'category' => isset( $s['category'] ) ? (string) $s['category'] : '',
				'limit'    => isset( $s['limit'] ) ? (int) $s['limit'] : 12,
				'columns' => isset( $s['columns'] ) ? (int) $s['columns'] : 6,
				'layout'  => isset( $s['layout'] ) ? (string) $s['layout'] : 'carousel',
			)
		);
	}
}
