<?php
/**
 * Elementor widget'ı: "Navigasyon Çapası" (velocity-menu-anchor).
 *
 * Sayfa içi bir hedef nokta (#id). Menü/buton `#id`'ye link verince oraya kayar. Sticky header
 * için scroll-margin-top ile üst boşluk verilir. Görsel çıktı yok (yalnız hedef).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Menu_Anchor
 */
class VST_Widget_Menu_Anchor extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-menu-anchor';
	}

	public function get_title() {
		return __( 'Navigasyon Çapası', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-anchor';
	}

	public function get_keywords() {
		return array( 'velocity', 'çapa', 'anchor', 'menü', 'kaydır', 'hedef' );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Navigasyon Çapası', 'velocity-storefront' ) ) );

		$this->add_control( 'anchor_id', array(
			'label'       => __( 'Çapa ID', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::TEXT,
			'default'     => 'bolum',
			'description' => __( 'Menü/butondan #bu-id ile bağlanın. Yalnız harf/rakam/tire.', 'velocity-storefront' ),
		) );
		$this->add_responsive_control( 'offset', array(
			'label'      => __( 'Üst boşluk (sticky header)', 'velocity-storefront' ),
			'type'       => \Elementor\Controls_Manager::SLIDER,
			'size_units' => array( 'px' ),
			'range'      => array( 'px' => array( 'min' => 0, 'max' => 300, 'step' => 5 ) ),
			'default'    => array( 'unit' => 'px', 'size' => 100 ),
			'selectors'  => array( '{{WRAPPER}} .vst-anchor' => 'scroll-margin-top: {{SIZE}}{{UNIT}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s  = $this->get_settings_for_display();
		$id = isset( $s['anchor_id'] ) ? sanitize_html_class( (string) $s['anchor_id'] ) : '';
		if ( '' === $id ) {
			$id = 'anchor-' . $this->get_id();
		}
		echo '<div class="vst-anchor" id="' . esc_attr( $id ) . '"></div>';
	}
}
