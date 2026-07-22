<?php
/**
 * Elementor widget'ı: "Aç/Kapa" (velocity-toggle).
 *
 * Tek başlıklı açılır-kapanır içerik — native <details>/<summary> (sıfır JS). Akordeon stillerini
 * paylaşır. Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Toggle
 */
class VST_Widget_Toggle extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-toggle';
	}

	public function get_title() {
		return __( 'Aç/Kapa', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-toggle';
	}

	public function get_keywords() {
		return array( 'velocity', 'aç kapa', 'toggle', 'detay', 'gizle göster' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Aç/Kapa', 'velocity-storefront' ) ) );

		$this->add_control( 'title', array(
			'label'   => __( 'Başlık', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Detayları göster', 'velocity-storefront' ),
		) );
		$this->add_control( 'content', array(
			'label'   => __( 'İçerik', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::WYSIWYG,
			'default' => '<p>' . __( 'Açılır içerik buraya.', 'velocity-storefront' ) . '</p>',
		) );
		$this->add_control( 'start_open', array(
			'label'        => __( 'Açık başlasın', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s       = $this->get_settings_for_display();
		$title   = isset( $s['title'] ) ? (string) $s['title'] : '';
		$content = isset( $s['content'] ) ? (string) $s['content'] : '';
		if ( '' === trim( $title ) ) {
			return;
		}
		$open = ( isset( $s['start_open'] ) && 'yes' === $s['start_open'] ) ? ' open' : '';
		?>
		<div class="vst-accordion">
			<details class="vst-acc-item"<?php echo $open; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
				<summary class="vst-acc-head">
					<span><?php echo esc_html( $title ); ?></span>
					<svg class="vst-acc-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
				</summary>
				<div class="vst-acc-body"><?php echo wp_kses_post( $content ); ?></div>
			</details>
		</div>
		<?php
	}
}
