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

	/** Paylaşılan widget stili (Kategori Vitrini/Fayda Kutuları/Banner). Widget'lar get_style_depends ile ister. */
	const HANDLE = 'vst-widgets';

	public function hooks() {
		// Bu kancalar YALNIZ Elementor aktifken tetiklenir → Elementor yoksa sessizce hiçbir şey yapılmaz.
		add_action( 'elementor/elements/categories_registered', array( $this, 'register_category' ) );
		add_action( 'elementor/widgets/register', array( $this, 'register_widgets' ) );
		// Stil handle'ı her zaman kayıtlı olsun (Elementor get_style_depends ile enqueue eder).
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'register_assets' ) );
	}

	/** Paylaşılan widget stili + JS'ini kaydet (idempotent). Aynı 'vst-widgets' handle'ı stil VE
	 *  script için ayrı registry'lerde kullanılır (Geri Sayım tik'i + Sekmeli Ürünler geçişi). */
	public static function register_assets() {
		if ( ! wp_style_is( self::HANDLE, 'registered' ) ) {
			wp_register_style( self::HANDLE, VST_URL . 'assets/widgets.css', array(), VST_VERSION );
		}
		if ( ! wp_script_is( self::HANDLE, 'registered' ) ) {
			wp_register_script( self::HANDLE, VST_URL . 'assets/widgets.js', array(), VST_VERSION, true );
		}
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

		$widgets = array(
			'class-vst-widget-products.php'       => 'VST_Widget_Products',
			'class-vst-widget-categories.php'     => 'VST_Widget_Categories',
			'class-vst-widget-infobox.php'        => 'VST_Widget_Infobox',
			'class-vst-widget-banner.php'         => 'VST_Widget_Banner',
			'class-vst-widget-countdown.php'      => 'VST_Widget_Countdown',
			'class-vst-widget-products-tabs.php'  => 'VST_Widget_Products_Tabs',
			'class-vst-widget-slider.php'         => 'VST_Widget_Slider',
			'class-vst-widget-brands.php'         => 'VST_Widget_Brands',
			'class-vst-widget-size-guide.php'     => 'VST_Widget_Size_Guide',
			'class-vst-widget-title.php'          => 'VST_Widget_Title',
			'class-vst-widget-text.php'           => 'VST_Widget_Text',
			'class-vst-widget-button.php'         => 'VST_Widget_Button',
			'class-vst-widget-accordion.php'      => 'VST_Widget_Accordion',
			'class-vst-widget-toggle.php'         => 'VST_Widget_Toggle',
			'class-vst-widget-content-tabs.php'   => 'VST_Widget_Content_Tabs',
			'class-vst-widget-testimonials.php'   => 'VST_Widget_Testimonials',
			'class-vst-widget-pricing.php'        => 'VST_Widget_Pricing',
			'class-vst-widget-social.php'         => 'VST_Widget_Social',
			'class-vst-widget-html-block.php'     => 'VST_Widget_Html_Block',
			'class-vst-widget-offcanvas.php'      => 'VST_Widget_Offcanvas',
			'class-vst-widget-menu-anchor.php'    => 'VST_Widget_Menu_Anchor',
			'class-vst-widget-counter.php'        => 'VST_Widget_Counter',
			'class-vst-widget-progress.php'       => 'VST_Widget_Progress',
			'class-vst-widget-list.php'           => 'VST_Widget_List',
			'class-vst-widget-gallery.php'        => 'VST_Widget_Gallery',
			// Faz 4: Theme Builder yapı taşları + blog.
			'class-vst-widget-header-part.php'    => 'VST_Widget_Header_Part',
			'class-vst-widget-product-part.php'   => 'VST_Widget_Product_Part',
			'class-vst-widget-archive-part.php'   => 'VST_Widget_Archive_Part',
			'class-vst-widget-posts.php'          => 'VST_Widget_Posts',
		);

		foreach ( $widgets as $file => $class ) {
			require_once VST_DIR . 'includes/elementor/widgets/' . $file;
			$widgets_manager->register( new $class() );
		}
	}
}
