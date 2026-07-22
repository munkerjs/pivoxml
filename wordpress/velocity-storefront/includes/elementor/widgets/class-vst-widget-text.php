<?php
/**
 * Elementor widget'ı: "Metin Bloğu" (velocity-text).
 *
 * WYSIWYG zengin metin bloğu (paragraf/liste/vurgu). Temel içerik yapı taşı. Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Text
 */
class VST_Widget_Text extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-text';
	}

	public function get_title() {
		return __( 'Metin Bloğu', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-text';
	}

	public function get_keywords() {
		return array( 'velocity', 'metin', 'text', 'paragraf', 'içerik' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Metin', 'velocity-storefront' ) ) );

		$this->add_control( 'content', array(
			'label'   => __( 'İçerik', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::WYSIWYG,
			'default' => '<p>' . __( 'Buraya metninizi yazın. Kalın, italik, liste ve bağlantı kullanabilirsiniz.', 'velocity-storefront' ) . '</p>',
		) );
		$this->add_responsive_control( 'align', array(
			'label'     => __( 'Hizalama', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::CHOOSE,
			'options'   => array(
				'left'    => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-text-align-left' ),
				'center'  => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-text-align-center' ),
				'right'   => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-text-align-right' ),
				'justify' => array( 'title' => __( 'İki yana', 'velocity-storefront' ), 'icon' => 'eicon-text-align-justify' ),
			),
			'default'   => '',
			'selectors' => array( '{{WRAPPER}} .vst-text' => 'text-align: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s       = $this->get_settings_for_display();
		$content = isset( $s['content'] ) ? (string) $s['content'] : '';
		if ( '' === trim( $content ) ) {
			return;
		}
		echo '<div class="vst-text">' . wp_kses_post( $content ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	}
}
