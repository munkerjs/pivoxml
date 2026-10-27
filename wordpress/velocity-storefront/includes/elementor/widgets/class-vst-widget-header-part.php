<?php
/**
 * Elementor widget'ı: "Header Öğesi" (velocity-header-part).
 *
 * Theme Builder ile Elementor'da tasarlanan ÖZEL header'da temanın header parçalarını basar: logo, canlı arama,
 * "Tüm Kategoriler" mega-menüsü, ana menü, ikonlar (hesap / favori / karşılaştır / sepet) ve mobil menü butonu.
 * Velocity temasının AYNI fonksiyonlarını çağırır → sepet çekmecesi, sayaç güncellemesi, favoriler, karşılaştırma ve
 * mobil menü özel header'da da ek ayarsız çalışır. Velocity teması aktif değilse editörde uyarı gösterir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Header_Part
 */
class VST_Widget_Header_Part extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-header-part';
	}

	public function get_title() {
		return __( 'Header Öğesi', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-header';
	}

	public function get_keywords() {
		return array( 'velocity', 'header', 'logo', 'arama', 'search', 'sepet', 'cart', 'menü', 'menu', 'hesap', 'favori' );
	}

	/** Parça → tema fonksiyonu. */
	private static function parts() {
		return array(
			'logo'   => array( __( 'Logo', 'velocity-storefront' ), 'vt_header_logo' ),
			'search' => array( __( 'Ürün arama (canlı sonuç)', 'velocity-storefront' ), 'vt_header_search' ),
			'cats'   => array( __( 'Tüm Kategoriler menüsü', 'velocity-storefront' ), 'vt_header_cats' ),
			'nav'    => array( __( 'Ana menü', 'velocity-storefront' ), 'vt_header_menu' ),
			'icons'  => array( __( 'İkonlar (hesap / favori / karşılaştır / sepet)', 'velocity-storefront' ), 'vt_header_icons' ),
			'burger' => array( __( 'Mobil menü butonu', 'velocity-storefront' ), 'vt_header_burger' ),
		);
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Header Öğesi', 'velocity-storefront' ) ) );

		$opts = array();
		foreach ( self::parts() as $k => $p ) {
			$opts[ $k ] = $p[0];
		}
		$this->add_control( 'part', array(
			'label'   => __( 'Öğe', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => $opts,
			'default' => 'icons',
		) );

		$yes = array(
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'label_on'     => __( 'Evet', 'velocity-storefront' ),
			'label_off'    => __( 'Hayır', 'velocity-storefront' ),
			'return_value' => 'yes',
			'default'      => 'yes',
			'condition'    => array( 'part' => 'icons' ),
		);
		$this->add_control( 'show_account', array_merge( $yes, array( 'label' => __( 'Hesabım', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_wishlist', array_merge( $yes, array( 'label' => __( 'Favoriler', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_compare', array_merge( $yes, array( 'label' => __( 'Karşılaştır', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_cart', array_merge( $yes, array( 'label' => __( 'Sepet', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_total', array_merge( $yes, array( 'label' => __( 'Sepet tutarı', 'velocity-storefront' ), 'condition' => array( 'part' => 'icons', 'show_cart' => 'yes' ) ) ) );
		$this->add_control( 'show_labels', array_merge( $yes, array( 'label' => __( 'Yazı etiketleri', 'velocity-storefront' ) ) ) );

		$this->add_control( 'burger_always', array(
			'label'        => __( 'Masaüstünde de göster', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
			'description'  => __( 'Kapalıyken yalnız mobil/tablette (≤900px) görünür.', 'velocity-storefront' ),
			'condition'    => array( 'part' => 'burger' ),
		) );

		$this->add_responsive_control( 'align', array(
			'label'     => __( 'Hizalama', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::CHOOSE,
			'options'   => array(
				'flex-start' => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-text-align-left' ),
				'center'     => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-text-align-center' ),
				'flex-end'   => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-text-align-right' ),
			),
			'selectors' => array( '{{WRAPPER}} .vt-el-hdr' => 'justify-content: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$part  = isset( $s['part'] ) ? (string) $s['part'] : 'icons';
		$parts = self::parts();
		if ( ! isset( $parts[ $part ] ) ) {
			return;
		}
		$fn = $parts[ $part ][1];
		if ( ! function_exists( $fn ) ) {
			$this->vst_editor_note( __( 'Bu öğe Velocity teması (≥1.9.0) aktifken çalışır.', 'velocity-storefront' ) );
			return;
		}
		$cls = 'vt-el-hdr vt-el-hdr--' . $part . ( 'burger' === $part && 'yes' === ( $s['burger_always'] ?? '' ) ? ' is-always' : '' );
		echo '<div class="' . esc_attr( $cls ) . '">';
		if ( 'icons' === $part ) {
			$on = static function ( $k ) use ( $s ) {
				return 'yes' === ( $s[ $k ] ?? 'yes' );
			};
			vt_header_icons( null, null, array(
				'show_account'  => $on( 'show_account' ),
				'show_wishlist' => $on( 'show_wishlist' ),
				'show_compare'  => $on( 'show_compare' ),
				'show_cart'     => $on( 'show_cart' ),
				'show_total'    => $on( 'show_total' ),
				'show_labels'   => $on( 'show_labels' ),
			) );
		} else {
			$fn();
		}
		echo '</div>';
	}
}
