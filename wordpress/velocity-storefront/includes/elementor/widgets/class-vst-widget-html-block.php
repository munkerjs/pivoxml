<?php
/**
 * Elementor widget'ı: "HTML Bloğu" (velocity-html-block).
 *
 * Kayıtlı bir HTML Bloğunu (vst_block) seçip render eder — bir kez tasarla, her yere göm.
 * İçerik VST_Blocks::render_block ile basılır (Elementor ile yapıldıysa Elementor içeriği).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Html_Block
 */
class VST_Widget_Html_Block extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-html-block';
	}

	public function get_title() {
		return __( 'HTML Bloğu', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-shortcode';
	}

	public function get_keywords() {
		return array( 'velocity', 'html', 'block', 'blok', 'şablon', 'yeniden kullanılabilir' );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'HTML Bloğu', 'velocity-storefront' ) ) );

		$blocks = class_exists( 'VST_Blocks' ) ? VST_Blocks::options() : array();

		if ( empty( $blocks ) ) {
			$this->add_control( 'no_blocks', array(
				'type'            => \Elementor\Controls_Manager::RAW_HTML,
				'raw'             => '<div style="padding:10px;background:#fff3cd;border-radius:4px;font-size:12px;">' . esc_html__( 'Henüz HTML Bloğu yok. WP menüsü > HTML Blokları\'ndan oluşturun.', 'velocity-storefront' ) . '</div>',
			) );
		}

		$this->add_control( 'block_id', array(
			'label'       => __( 'Blok seç', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::SELECT,
			'options'     => array( '' => __( '— Seç —', 'velocity-storefront' ) ) + $blocks,
			'default'     => '',
			'label_block' => true,
		) );

		$this->end_controls_section();
	}

	protected function render() {
		if ( ! class_exists( 'VST_Blocks' ) ) {
			return;
		}
		$s  = $this->get_settings_for_display();
		$id = isset( $s['block_id'] ) ? (int) $s['block_id'] : 0;
		if ( ! $id ) {
			if ( \Elementor\Plugin::$instance->editor->is_edit_mode() ) {
				echo '<div style="padding:16px;border:1px dashed #ccc;text-align:center;color:#888;">' . esc_html__( 'Bir HTML Bloğu seçin.', 'velocity-storefront' ) . '</div>';
			}
			return;
		}
		echo VST_Blocks::render_block( $id ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- blok içeriği (Elementor/the_content) zaten kaçışlı.
	}
}
