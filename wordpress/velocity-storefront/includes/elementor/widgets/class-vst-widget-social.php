<?php
/**
 * Elementor widget'ı: "Sosyal Butonlar" (velocity-social).
 *
 * Sosyal medya / iletişim ikon butonları (ikon + bağlantı). Yuvarlak/kare stil, hizalama.
 * Saf render (JS yok). Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Social
 */
class VST_Widget_Social extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-social';
	}

	public function get_title() {
		return __( 'Sosyal Butonlar', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-social-icons';
	}

	public function get_keywords() {
		return array( 'velocity', 'sosyal', 'social', 'ikon', 'paylaş', 'takip' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Sosyal Butonlar', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'icon', array(
			'label'   => __( 'İkon', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::ICONS,
			'default' => array( 'value' => 'fab fa-instagram', 'library' => 'fa-brands' ),
		) );
		$repeater->add_control( 'url', array(
			'label'       => __( 'Bağlantı', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
			'default'     => array( 'url' => '#', 'is_external' => 'on' ),
		) );
		$repeater->add_control( 'label', array(
			'label'   => __( 'Etiket (erişilebilirlik)', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => '',
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Butonlar', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ label }}}',
			'default'     => array(
				array( 'icon' => array( 'value' => 'fab fa-instagram', 'library' => 'fa-brands' ), 'label' => 'Instagram', 'url' => array( 'url' => '#' ) ),
				array( 'icon' => array( 'value' => 'fab fa-facebook-f', 'library' => 'fa-brands' ), 'label' => 'Facebook', 'url' => array( 'url' => '#' ) ),
				array( 'icon' => array( 'value' => 'fab fa-whatsapp', 'library' => 'fa-brands' ), 'label' => 'WhatsApp', 'url' => array( 'url' => '#' ) ),
			),
		) );

		$this->add_control( 'shape', array(
			'label'   => __( 'Şekil', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array(
				'circle'  => __( 'Yuvarlak', 'velocity-storefront' ),
				'rounded' => __( 'Yumuşak köşe', 'velocity-storefront' ),
				'square'  => __( 'Kare', 'velocity-storefront' ),
			),
			'default' => 'circle',
		) );
		$this->add_responsive_control( 'align', array(
			'label'     => __( 'Hizalama', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::CHOOSE,
			'options'   => array(
				'flex-start' => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-h-align-left' ),
				'center'     => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-h-align-center' ),
				'flex-end'   => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-h-align-right' ),
			),
			'default'   => 'flex-start',
			'selectors' => array( '{{WRAPPER}} .vst-social' => 'justify-content: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = isset( $s['items'] ) && is_array( $s['items'] ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$shape = in_array( ( $s['shape'] ?? 'circle' ), array( 'circle', 'rounded', 'square' ), true ) ? $s['shape'] : 'circle';
		?>
		<div class="vst-social vst-social--<?php echo esc_attr( $shape ); ?>">
			<?php foreach ( $items as $i => $item ) :
				if ( empty( $item['icon']['value'] ) ) { continue; }
				$label = isset( $item['label'] ) && '' !== trim( (string) $item['label'] ) ? (string) $item['label'] : __( 'Sosyal bağlantı', 'velocity-storefront' );
				$key = 'social_' . $i;
				$this->add_render_attribute( $key, 'class', 'vst-social-btn' );
				$this->add_render_attribute( $key, 'aria-label', $label );
				if ( ! empty( $item['url']['url'] ) ) {
					$this->add_link_attributes( $key, $item['url'] );
				}
				?>
				<a <?php echo $this->get_render_attribute_string( $key ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
					<?php \Elementor\Icons_Manager::render_icon( $item['icon'], array( 'aria-hidden' => 'true' ) ); ?>
				</a>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
