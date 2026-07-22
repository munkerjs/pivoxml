<?php
/**
 * Elementor widget'ı: "Buton" (velocity-button).
 *
 * Genel amaçlı eylem butonu: metin + bağlantı + stil (dolu/çerçeveli) + boyut + ikon + hizalama.
 * Marka rengi + design-system hover'ı otomatik. Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Button
 */
class VST_Widget_Button extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-button';
	}

	public function get_title() {
		return __( 'Buton', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-button';
	}

	public function get_keywords() {
		return array( 'velocity', 'buton', 'button', 'cta', 'bağlantı' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Buton', 'velocity-storefront' ) ) );

		$this->add_control( 'text', array(
			'label'   => __( 'Metin', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Alışverişe Başla', 'velocity-storefront' ),
		) );
		$this->add_control( 'link', array(
			'label'       => __( 'Bağlantı', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
			'default'     => array( 'url' => '#' ),
		) );
		$this->add_control( 'icon', array(
			'label' => __( 'İkon', 'velocity-storefront' ),
			'type'  => \Elementor\Controls_Manager::ICONS,
		) );
		$this->add_control( 'variant', array(
			'label'   => __( 'Stil', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array(
				'fill'    => __( 'Dolu', 'velocity-storefront' ),
				'outline' => __( 'Çerçeveli', 'velocity-storefront' ),
			),
			'default' => 'fill',
		) );
		$this->add_control( 'size', array(
			'label'   => __( 'Boyut', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array(
				'sm' => __( 'Küçük', 'velocity-storefront' ),
				'md' => __( 'Orta', 'velocity-storefront' ),
				'lg' => __( 'Büyük', 'velocity-storefront' ),
			),
			'default' => 'md',
		) );
		$this->add_control( 'full_width', array(
			'label'        => __( 'Tam genişlik', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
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
			'selectors' => array( '{{WRAPPER}} .vst-btn-wrap' => 'text-align: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s    = $this->get_settings_for_display();
		$text = isset( $s['text'] ) ? (string) $s['text'] : '';
		if ( '' === trim( $text ) ) {
			return;
		}
		$variant = ( isset( $s['variant'] ) && 'outline' === $s['variant'] ) ? 'outline' : 'fill';
		$size    = in_array( ( $s['size'] ?? 'md' ), array( 'sm', 'md', 'lg' ), true ) ? $s['size'] : 'md';
		$full    = ( isset( $s['full_width'] ) && 'yes' === $s['full_width'] ) ? ' vst-el-btn--full' : '';

		$this->add_render_attribute( 'btn', 'class', 'vst-el-btn vst-el-btn--' . $variant . ' vst-el-btn--' . $size . $full );
		if ( ! empty( $s['link']['url'] ) ) {
			$this->add_link_attributes( 'btn', $s['link'] );
		}
		?>
		<div class="vst-btn-wrap">
			<a <?php echo $this->get_render_attribute_string( 'btn' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
				<?php if ( ! empty( $s['icon']['value'] ) ) : ?><span class="vst-el-btn-icon"><?php \Elementor\Icons_Manager::render_icon( $s['icon'], array( 'aria-hidden' => 'true' ) ); ?></span><?php endif; ?>
				<span><?php echo esc_html( $text ); ?></span>
			</a>
		</div>
		<?php
	}
}
