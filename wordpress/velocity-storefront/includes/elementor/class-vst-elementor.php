<?php
/**
 * Native Elementor entegrasyonu — YÖNETİCİ.
 *
 * "Velocity" widget kategorisini ve kendi widget'larımızı Elementor'a kaydeder. Widget'lar
 * \Elementor\Widget_Base'e bağımlı olduğundan YALNIZ Elementor yüklüyken require edilir
 * (register callback'i yalnız Elementor aktifken tetiklenir → Elementor yoksa fatal yok).
 *
 * Widget'lar bilerek TEMADA değil EKLENTİDE: Elementor'un kendi kuralı "tema-bağımsız içerik
 * eklentide olmalı" (tema değişse de sayfalar bozulmasın). Stil/CSS-değişkenleri temada kalır.
 *
 * Yeni widget eklemek: includes/elementor/widgets/ altına bir dosya + register_widgets()'a bir satır.
 * Minimum Elementor: 3.5 (modern `elementor/widgets/register` + `$manager->register()` API'si).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Elementor
 */
class VST_Elementor {

	/** Modern kayıt API'sinin geldiği minimum Elementor sürümü. */
	const MIN_ELEMENTOR = '3.5.0';

	public function hooks() {
		// Bu kancalar YALNIZ Elementor aktifken tetiklenir → Elementor yoksa sessizce hiçbir şey yapılmaz.
		add_action( 'elementor/elements/categories_registered', array( $this, 'register_category' ) );
		add_action( 'elementor/widgets/register', array( $this, 'register_widgets' ) );
	}

	/**
	 * Elementor panelinde "Velocity" widget kategorisi.
	 *
	 * @param \Elementor\Elements_Manager $elements_manager
	 */
	public function register_category( $elements_manager ) {
		$elements_manager->add_category(
			'velocity',
			array(
				'title' => __( 'Velocity', 'velocity-storefront' ),
				'icon'  => 'eicon-woocommerce',
			)
		);
	}

	/**
	 * Widget'ları kaydet. Base + widget sınıfları BURADA require edilir (Elementor kesin yüklü).
	 *
	 * @param \Elementor\Widgets_Manager $widgets_manager
	 */
	public function register_widgets( $widgets_manager ) {
		require_once VST_DIR . 'includes/elementor/class-vst-widget-base.php';
		require_once VST_DIR . 'includes/elementor/widgets/class-vst-widget-products.php';

		$widgets_manager->register( new VST_Widget_Products() );
	}
}
