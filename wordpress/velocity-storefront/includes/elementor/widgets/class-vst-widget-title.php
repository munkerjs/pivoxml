<?php
/**
 * Elementor widget'ı: "Başlık" (velocity-title).
 *
 * Bölüm başlığı + opsiyonel alt başlık; hizalama + dekoratif stil (sade / alt-çizgi / vurgu çizgisi).
 * Temel içerik yapı taşı. Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Title
 */
class VST_Widget_Title extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-title';
	}

	public function get_title() {
		return __( 'Başlık', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-t-letter';
	}

	public function get_keywords() {
		return array( 'velocity', 'başlık', 'title', 'heading', 'bölüm' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Başlık', 'velocity-storefront' ) ) );

		$this->add_control( 'title', array(
			'label'   => __( 'Başlık', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Bölüm Başlığı', 'velocity-storefront' ),
		) );
		$this->add_control( 'subtitle', array(
			'label'       => __( 'Alt başlık', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::TEXTAREA,
			'rows'        => 2,
			'default'     => '',
			'placeholder' => __( 'İsteğe bağlı', 'velocity-storefront' ),
		) );
		$this->add_control( 'tag', array(
			'label'   => __( 'HTML etiketi', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array( 'h1' => 'H1', 'h2' => 'H2', 'h3' => 'H3', 'h4' => 'H4' ),
			'default' => 'h2',
		) );
		$this->add_control( 'style', array(
			'label'   => __( 'Stil', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array(
				'plain'     => __( 'Sade', 'velocity-storefront' ),
				'underline' => __( 'Alt çizgi', 'velocity-storefront' ),
				'accent'    => __( 'Vurgu çizgisi', 'velocity-storefront' ),
			),
			'default' => 'plain',
		) );
		$this->add_responsive_control( 'align', array(
			'label'     => __( 'Hizalama', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::CHOOSE,
			'options'   => array(
				'left'   => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-text-align-left' ),
				'center' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-text-align-center' ),
				'right'  => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-text-align-right' ),
			),
			'default'   => 'left',
			'selectors' => array( '{{WRAPPER}} .vst-title' => 'text-align: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$title = isset( $s['title'] ) ? trim( (string) $s['title'] ) : '';
		if ( '' === $title ) {
			return;
		}
		$sub   = isset( $s['subtitle'] ) ? trim( (string) $s['subtitle'] ) : '';
		$tag   = in_array( ( $s['tag'] ?? 'h2' ), array( 'h1', 'h2', 'h3', 'h4' ), true ) ? $s['tag'] : 'h2';
		$style = in_array( ( $s['style'] ?? 'plain' ), array( 'plain', 'underline', 'accent' ), true ) ? $s['style'] : 'plain';
		?>
		<div class="vst-title vst-title--<?php echo esc_attr( $style ); ?>">
			<<?php echo esc_attr( $tag ); ?> class="vst-title-heading"><?php echo esc_html( $title ); ?></<?php echo esc_attr( $tag ); ?>>
			<?php if ( '' !== $sub ) : ?><p class="vst-title-sub"><?php echo esc_html( $sub ); ?></p><?php endif; ?>
		</div>
		<?php
	}
}
