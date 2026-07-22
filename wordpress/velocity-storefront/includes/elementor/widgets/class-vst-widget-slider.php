<?php
/**
 * Elementor widget'ı: "Hero Slider" (velocity-slider).
 *
 * Tam genişlik, tek-slayt kayan hero/kampanya slider'ı: her slayt arka plan görseli + overlay +
 * üst-metin/başlık/metin/buton. Autoplay, ok, nokta; dokunmatik kaydırma. Motor assets/widgets.js.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Slider
 */
class VST_Widget_Slider extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-slider';
	}

	public function get_title() {
		return __( 'Hero Slider', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-slider-full-screen';
	}

	public function get_keywords() {
		return array( 'velocity', 'slider', 'hero', 'slayt', 'kampanya', 'carousel' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section( 'section_slides', array( 'label' => __( 'Slaytlar', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'image', array(
			'label'   => __( 'Arka plan görseli', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::MEDIA,
			'default' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ),
		) );
		$repeater->add_control( 'eyebrow', array(
			'label'   => __( 'Üst metin', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'YENİ SEZON', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'heading', array(
			'label'   => __( 'Başlık', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'İndirimleri Kaçırma', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'text', array(
			'label'   => __( 'Metin', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXTAREA,
			'rows'    => 2,
			'default' => __( 'Seçili ürünlerde %50’ye varan fırsatlar.', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'button_text', array(
			'label'   => __( 'Buton metni', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Alışverişe Başla', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'button_link', array(
			'label'       => __( 'Buton bağlantısı', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
			'default'     => array( 'url' => '' ),
		) );

		$this->add_control( 'slides', array(
			'label'       => __( 'Slaytlar', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ heading }}}',
			'default'     => array(
				array( 'eyebrow' => __( 'YENİ SEZON', 'velocity-storefront' ), 'heading' => __( 'İndirimleri Kaçırma', 'velocity-storefront' ), 'text' => __( 'Seçili ürünlerde %50’ye varan fırsatlar.', 'velocity-storefront' ), 'button_text' => __( 'Alışverişe Başla', 'velocity-storefront' ), 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
				array( 'eyebrow' => __( 'ÖNE ÇIKAN', 'velocity-storefront' ), 'heading' => __( 'Çok Satan Ürünler', 'velocity-storefront' ), 'text' => __( 'En beğenilenleri keşfet.', 'velocity-storefront' ), 'button_text' => __( 'İncele', 'velocity-storefront' ), 'image' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ) ),
			),
		) );

		$this->end_controls_section();

		$this->start_controls_section( 'section_settings', array( 'label' => __( 'Ayarlar', 'velocity-storefront' ) ) );

		$this->add_control( 'overlay', array(
			'label'        => __( 'Karartma katmanı', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_control( 'halign', array(
			'label'   => __( 'Yatay hizalama', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::CHOOSE,
			'options' => array(
				'left'   => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-h-align-left' ),
				'center' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-h-align-center' ),
				'right'  => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-h-align-right' ),
			),
			'default' => 'left',
			'toggle'  => false,
		) );
		$this->add_control( 'valign', array(
			'label'   => __( 'Dikey hizalama', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::CHOOSE,
			'options' => array(
				'top'    => array( 'title' => __( 'Üst', 'velocity-storefront' ), 'icon' => 'eicon-v-align-top' ),
				'middle' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-v-align-middle' ),
				'bottom' => array( 'title' => __( 'Alt', 'velocity-storefront' ), 'icon' => 'eicon-v-align-bottom' ),
			),
			'default' => 'middle',
			'toggle'  => false,
		) );
		$this->add_control( 'autoplay', array(
			'label'        => __( 'Otomatik oynat', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_control( 'interval', array(
			'label'     => __( 'Süre (ms)', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::NUMBER,
			'min'       => 1500,
			'max'       => 15000,
			'step'      => 500,
			'default'   => 5000,
			'condition' => array( 'autoplay' => 'yes' ),
		) );
		$this->add_control( 'arrows', array(
			'label'        => __( 'Ok butonları', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_control( 'dots', array(
			'label'        => __( 'Noktalar', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_responsive_control( 'height', array(
			'label'      => __( 'Yükseklik', 'velocity-storefront' ),
			'type'       => \Elementor\Controls_Manager::SLIDER,
			'size_units' => array( 'px', 'vh' ),
			'range'      => array( 'px' => array( 'min' => 240, 'max' => 900, 'step' => 10 ), 'vh' => array( 'min' => 30, 'max' => 100 ) ),
			'default'        => array( 'unit' => 'px', 'size' => 460 ),
			'tablet_default' => array( 'unit' => 'px', 'size' => 380 ),
			'mobile_default' => array( 'unit' => 'px', 'size' => 300 ),
			'selectors'  => array( '{{WRAPPER}} .vst-slide' => 'min-height: {{SIZE}}{{UNIT}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s      = $this->get_settings_for_display();
		$slides = isset( $s['slides'] ) && is_array( $s['slides'] ) ? $s['slides'] : array();
		if ( empty( $slides ) ) {
			return;
		}
		$halign  = in_array( ( $s['halign'] ?? 'left' ), array( 'left', 'center', 'right' ), true ) ? $s['halign'] : 'left';
		$valign  = in_array( ( $s['valign'] ?? 'middle' ), array( 'top', 'middle', 'bottom' ), true ) ? $s['valign'] : 'middle';
		$overlay = ( isset( $s['overlay'] ) && 'yes' === $s['overlay'] );
		$many    = count( $slides ) > 1;
		$autoplay = ( isset( $s['autoplay'] ) && 'yes' === $s['autoplay'] ) ? '1' : '0';
		$interval = isset( $s['interval'] ) ? max( 1500, (int) $s['interval'] ) : 5000;
		$arrows  = $many && ( ! isset( $s['arrows'] ) || 'yes' === $s['arrows'] );
		$dots    = $many && ( ! isset( $s['dots'] ) || 'yes' === $s['dots'] );
		?>
		<div class="vst-slider" data-autoplay="<?php echo esc_attr( $autoplay ); ?>" data-interval="<?php echo esc_attr( (string) $interval ); ?>">
			<div class="vst-slider-track">
				<?php foreach ( $slides as $i => $slide ) :
					$img = isset( $slide['image']['url'] ) ? (string) $slide['image']['url'] : '';
					$style = $img ? ' style="background-image:url(' . esc_url( $img ) . ')"' : '';
					$btn_ok = ( ! empty( $slide['button_text'] ) && ! empty( $slide['button_link']['url'] ) );
					if ( $btn_ok ) {
						$key = 'slide_btn_' . $i;
						$this->add_link_attributes( $key, $slide['button_link'] );
						$this->add_render_attribute( $key, 'class', 'vst-slide-btn' );
					}
					?>
					<div class="vst-slide" data-halign="<?php echo esc_attr( $halign ); ?>" data-valign="<?php echo esc_attr( $valign ); ?>"<?php echo $style; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
						<?php if ( $overlay ) : ?><span class="vst-slide-ov" aria-hidden="true"></span><?php endif; ?>
						<div class="vst-slide-in">
							<?php if ( ! empty( $slide['eyebrow'] ) ) : ?><span class="vst-slide-eyebrow"><?php echo esc_html( $slide['eyebrow'] ); ?></span><?php endif; ?>
							<?php if ( ! empty( $slide['heading'] ) ) : ?><h2 class="vst-slide-heading"><?php echo esc_html( $slide['heading'] ); ?></h2><?php endif; ?>
							<?php if ( ! empty( $slide['text'] ) ) : ?><p class="vst-slide-text"><?php echo esc_html( $slide['text'] ); ?></p><?php endif; ?>
							<?php if ( $btn_ok ) : ?><a <?php echo $this->get_render_attribute_string( $key ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>><?php echo esc_html( $slide['button_text'] ); ?></a><?php endif; ?>
						</div>
					</div>
				<?php endforeach; ?>
			</div>
			<?php if ( $arrows ) : ?>
				<button type="button" class="vst-slider-arrow" data-dir="prev" aria-label="<?php esc_attr_e( 'Önceki', 'velocity-storefront' ); ?>">
					<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
				</button>
				<button type="button" class="vst-slider-arrow" data-dir="next" aria-label="<?php esc_attr_e( 'Sonraki', 'velocity-storefront' ); ?>">
					<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
				</button>
			<?php endif; ?>
			<?php if ( $dots ) : ?>
				<div class="vst-slider-dots" role="tablist">
					<?php foreach ( $slides as $i => $slide ) : ?>
						<button type="button" class="vst-slider-dot<?php echo 0 === $i ? ' is-active' : ''; ?>" role="tab" aria-label="<?php echo esc_attr( sprintf( __( 'Slayt %d', 'velocity-storefront' ), $i + 1 ) ); ?>"></button>
					<?php endforeach; ?>
				</div>
			<?php endif; ?>
		</div>
		<?php
	}
}
