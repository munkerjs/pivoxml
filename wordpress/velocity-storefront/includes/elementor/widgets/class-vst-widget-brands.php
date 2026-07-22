<?php
/**
 * Elementor widget'ı: "Markalar" (velocity-brands).
 *
 * Marka logolarını responsive ızgarada gösterir (opsiyonel bağlantı + grayscale→renk hover).
 * Logolar elle eklenir (taksonomiye bağımlı değil). Bağımsız (WooCommerce gerekmez).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Brands
 */
class VST_Widget_Brands extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-brands';
	}

	public function get_title() {
		return __( 'Markalar', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-logo';
	}

	public function get_keywords() {
		return array( 'velocity', 'marka', 'brand', 'logo', 'iş ortağı' );
	}

	public function get_style_depends() {
		// VST_Carousel::HANDLE: başlık .vst-carousel-title stili carousel.css'te (tek başına Markalar
		// sayfasında da yüklensin).
		return array( VST_Elementor::HANDLE, VST_Carousel::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section( 'section_content', array( 'label' => __( 'Markalar', 'velocity-storefront' ) ) );

		$this->add_control( 'title', array(
			'label'       => __( 'Başlık', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::TEXT,
			'default'     => '',
			'placeholder' => __( 'Bölüm başlığı (boş bırakılabilir)', 'velocity-storefront' ),
		) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'image', array(
			'label'   => __( 'Logo', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::MEDIA,
			'default' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ),
		) );
		$repeater->add_control( 'name', array(
			'label'   => __( 'Ad (alt metin)', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => '',
		) );
		$repeater->add_control( 'link', array(
			'label'       => __( 'Bağlantı', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
			'default'     => array( 'url' => '' ),
		) );

		$this->add_control( 'brands', array(
			'label'       => __( 'Logolar', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ name }}}',
			'default'     => array(
				array( 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
				array( 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
				array( 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
				array( 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
			),
		) );

		$this->add_control( 'grayscale', array(
			'label'        => __( 'Grayscale → hover’da renk', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );

		$this->add_responsive_control( 'columns', array(
			'label'           => __( 'Sütun sayısı', 'velocity-storefront' ),
			'type'            => \Elementor\Controls_Manager::NUMBER,
			'min'             => 2,
			'max'             => 8,
			'step'            => 1,
			'default'         => 5,
			'desktop_default' => 5,
			'tablet_default'  => 4,
			'mobile_default'  => 2,
			'selectors'       => array( '{{WRAPPER}} .vst-brands' => '--cols: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s      = $this->get_settings_for_display();
		$brands = isset( $s['brands'] ) && is_array( $s['brands'] ) ? $s['brands'] : array();
		if ( empty( $brands ) ) {
			return;
		}
		$title = isset( $s['title'] ) ? trim( (string) $s['title'] ) : '';
		$gray  = ( isset( $s['grayscale'] ) && 'yes' === $s['grayscale'] ) ? ' is-grayscale' : '';
		?>
		<section class="vst-brands-wrap">
			<?php if ( '' !== $title ) : ?>
				<h2 class="vst-carousel-title" style="margin:0 0 20px;"><?php echo esc_html( $title ); ?></h2>
			<?php endif; ?>
			<div class="vst-brands<?php echo esc_attr( $gray ); ?>">
				<?php
				foreach ( $brands as $i => $brand ) {
					$img = isset( $brand['image']['url'] ) ? (string) $brand['image']['url'] : '';
					if ( '' === $img ) {
						continue;
					}
					$name = isset( $brand['name'] ) ? (string) $brand['name'] : '';
					$has_link = ! empty( $brand['link']['url'] );
					$img_html = '<img src="' . esc_url( $img ) . '" alt="' . esc_attr( $name ) . '" loading="lazy" />';
					if ( $has_link ) {
						$key = 'brand_' . $i;
						$this->add_link_attributes( $key, $brand['link'] );
						$this->add_render_attribute( $key, 'class', 'vst-brand' );
						echo '<a ' . $this->get_render_attribute_string( $key ) . '>' . $img_html . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
					} else {
						echo '<span class="vst-brand">' . $img_html . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
					}
				}
				?>
			</div>
		</section>
		<?php
	}
}
