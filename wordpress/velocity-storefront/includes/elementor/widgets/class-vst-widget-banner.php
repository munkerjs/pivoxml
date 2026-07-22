<?php
/**
 * Elementor widget'ı: "Banner" (velocity-banner).
 *
 * Arka plan görseli üzerine overlay + üst-metin/başlık/metin/buton. Kampanya şeritleri,
 * kategori tanıtım bloğu için. Bağımsız (WooCommerce'ye gerek yok).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Banner
 */
class VST_Widget_Banner extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-banner';
	}

	public function get_title() {
		return __( 'Banner', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-image-rollover';
	}

	public function get_keywords() {
		return array( 'velocity', 'banner', 'kampanya', 'promo', 'görsel', 'cta' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Banner', 'velocity-storefront' ) )
		);

		$this->add_control(
			'image',
			array(
				'label'   => __( 'Arka plan görseli', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::MEDIA,
				'default' => array( 'url' => \Elementor\Utils::get_placeholder_image_src() ),
			)
		);

		$this->add_control(
			'eyebrow',
			array(
				'label'   => __( 'Üst metin', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXT,
				'default' => __( 'YENİ SEZON', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'heading',
			array(
				'label'   => __( 'Başlık', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXT,
				'default' => __( 'İndirimleri Kaçırma', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'text',
			array(
				'label'   => __( 'Metin', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXTAREA,
				'rows'    => 3,
				'default' => __( 'Seçili ürünlerde %50’ye varan fırsatlar.', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'button_text',
			array(
				'label'   => __( 'Buton metni', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXT,
				'default' => __( 'Alışverişe Başla', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'button_link',
			array(
				'label'       => __( 'Buton bağlantısı', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::URL,
				'placeholder' => 'https://…',
				'default'     => array( 'url' => '' ),
			)
		);

		$this->add_control(
			'overlay',
			array(
				'label'        => __( 'Karartma katmanı', 'velocity-storefront' ),
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'label_on'     => __( 'Açık', 'velocity-storefront' ),
				'label_off'    => __( 'Kapalı', 'velocity-storefront' ),
				'return_value' => 'yes',
				'default'      => 'yes',
				'description'  => __( 'Metin okunurluğu için görselin üzerine koyu geçiş.', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'halign',
			array(
				'label'   => __( 'Yatay hizalama', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::CHOOSE,
				'options' => array(
					'left'   => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-h-align-left' ),
					'center' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-h-align-center' ),
					'right'  => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-h-align-right' ),
				),
				'default' => 'left',
				'toggle'  => false,
			)
		);

		$this->add_control(
			'valign',
			array(
				'label'   => __( 'Dikey hizalama', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::CHOOSE,
				'options' => array(
					'top'    => array( 'title' => __( 'Üst', 'velocity-storefront' ), 'icon' => 'eicon-v-align-top' ),
					'middle' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-v-align-middle' ),
					'bottom' => array( 'title' => __( 'Alt', 'velocity-storefront' ), 'icon' => 'eicon-v-align-bottom' ),
				),
				'default' => 'middle',
				'toggle'  => false,
			)
		);

		$this->add_responsive_control(
			'min_height',
			array(
				'label'      => __( 'Yükseklik', 'velocity-storefront' ),
				'type'       => \Elementor\Controls_Manager::SLIDER,
				'size_units' => array( 'px', 'vh' ),
				'range'      => array(
					'px' => array( 'min' => 160, 'max' => 800, 'step' => 10 ),
					'vh' => array( 'min' => 20, 'max' => 100 ),
				),
				'default'        => array( 'unit' => 'px', 'size' => 320 ),
				'tablet_default' => array( 'unit' => 'px', 'size' => 320 ),
				'mobile_default' => array( 'unit' => 'px', 'size' => 260 ), // mobil yükseklik Elementor'un kendi (yüksek özgüllüklü) kuralından gelsin
				'selectors'      => array(
					'{{WRAPPER}} .vst-banner' => 'min-height: {{SIZE}}{{UNIT}};',
				),
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		$s       = $this->get_settings_for_display();
		$img     = isset( $s['image']['url'] ) ? (string) $s['image']['url'] : '';
		$eyebrow = isset( $s['eyebrow'] ) ? (string) $s['eyebrow'] : '';
		$heading = isset( $s['heading'] ) ? (string) $s['heading'] : '';
		$text    = isset( $s['text'] ) ? (string) $s['text'] : '';
		$btntext = isset( $s['button_text'] ) ? (string) $s['button_text'] : '';
		$halign  = in_array( ( $s['halign'] ?? 'left' ), array( 'left', 'center', 'right' ), true ) ? $s['halign'] : 'left';
		$valign  = in_array( ( $s['valign'] ?? 'middle' ), array( 'top', 'middle', 'bottom' ), true ) ? $s['valign'] : 'middle';
		$overlay = ( isset( $s['overlay'] ) && 'yes' === $s['overlay'] );

		$style = $img ? ' style="background-image:url(' . esc_url( $img ) . ')"' : '';

		// Buton bağlantısı (URL kontrolü): render attribute'larını Elementor'a bırak (rel/target/nofollow).
		$has_btn = ( '' !== $btntext && ! empty( $s['button_link']['url'] ) );
		if ( $has_btn ) {
			$this->add_link_attributes( 'vst_btn', $s['button_link'] );
			$this->add_render_attribute( 'vst_btn', 'class', 'vst-banner-btn' );
		}
		?>
		<div class="vst-banner" data-halign="<?php echo esc_attr( $halign ); ?>" data-valign="<?php echo esc_attr( $valign ); ?>"<?php echo $style; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- url zaten esc_url'li. ?>>
			<?php if ( $overlay ) : ?>
				<span class="vst-banner-ov" aria-hidden="true"></span>
			<?php endif; ?>
			<div class="vst-banner-in">
				<?php if ( '' !== $eyebrow ) : ?>
					<span class="vst-banner-eyebrow"><?php echo esc_html( $eyebrow ); ?></span>
				<?php endif; ?>
				<?php if ( '' !== $heading ) : ?>
					<h2 class="vst-banner-heading"><?php echo esc_html( $heading ); ?></h2>
				<?php endif; ?>
				<?php if ( '' !== $text ) : ?>
					<p class="vst-banner-text"><?php echo esc_html( $text ); ?></p>
				<?php endif; ?>
				<?php if ( $has_btn ) : ?>
					<a <?php echo $this->get_render_attribute_string( 'vst_btn' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor attribute'ları kaçışlı. ?>><?php echo esc_html( $btntext ); ?></a>
				<?php endif; ?>
			</div>
		</div>
		<?php
	}
}
