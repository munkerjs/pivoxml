<?php
/**
 * Elementor widget'ı: "Beden Rehberi" (velocity-size-guide).
 *
 * Bir buton → modal (popup) içinde beden tablosu / ölçü rehberi (WYSIWYG). Modal motoru
 * assets/widgets.js (overlay/Esc/kapat). Bağımsız (WooCommerce gerekmez).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Size_Guide
 */
class VST_Widget_Size_Guide extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-size-guide';
	}

	public function get_title() {
		return __( 'Beden Rehberi', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-table';
	}

	public function get_keywords() {
		return array( 'velocity', 'beden', 'size', 'rehber', 'tablo', 'ölçü', 'modal' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section( 'section_content', array( 'label' => __( 'Beden Rehberi', 'velocity-storefront' ) ) );

		$this->add_control( 'button_text', array(
			'label'   => __( 'Buton metni', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Beden Rehberi', 'velocity-storefront' ),
		) );

		$this->add_control( 'align', array(
			'label'   => __( 'Buton hizası', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::CHOOSE,
			'options' => array(
				'left'   => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-text-align-left' ),
				'center' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-text-align-center' ),
				'right'  => array( 'title' => __( 'Sağ', 'velocity-storefront' ), 'icon' => 'eicon-text-align-right' ),
			),
			'default'   => 'left',
			'toggle'    => false,
			'selectors' => array( '{{WRAPPER}} .vst-sg' => 'text-align: {{VALUE}};' ),
		) );

		$this->add_control( 'modal_title', array(
			'label'   => __( 'Modal başlığı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Beden Rehberi', 'velocity-storefront' ),
		) );

		$this->add_control( 'content', array(
			'label'   => __( 'İçerik (tablo/metin)', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::WYSIWYG,
			'default' => '<table><thead><tr><th>Beden</th><th>Göğüs (cm)</th><th>Bel (cm)</th></tr></thead><tbody><tr><td>S</td><td>88-92</td><td>72-76</td></tr><tr><td>M</td><td>96-100</td><td>80-84</td></tr><tr><td>L</td><td>104-108</td><td>88-92</td></tr></tbody></table>',
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s        = $this->get_settings_for_display();
		$btn_text = isset( $s['button_text'] ) && '' !== trim( (string) $s['button_text'] ) ? (string) $s['button_text'] : __( 'Beden Rehberi', 'velocity-storefront' );
		$title    = isset( $s['modal_title'] ) ? (string) $s['modal_title'] : '';
		$content  = isset( $s['content'] ) ? (string) $s['content'] : '';
		$modal_id = 'vst-sg-' . $this->get_id(); // Elementor öğe kimliği → sayfada benzersiz.
		?>
		<div class="vst-sg">
			<button type="button" class="vst-sg-btn" data-vst-modal="<?php echo esc_attr( $modal_id ); ?>">
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h18M3 12h18M3 17h18"/></svg>
				<?php echo esc_html( $btn_text ); ?>
			</button>
			<div class="vst-modal" id="<?php echo esc_attr( $modal_id ); ?>" role="dialog" aria-modal="true" aria-label="<?php echo esc_attr( $title ? $title : $btn_text ); ?>">
				<div class="vst-modal-box" role="document">
					<div class="vst-modal-head">
						<?php if ( '' !== trim( $title ) ) : ?><h3 class="vst-modal-title"><?php echo esc_html( $title ); ?></h3><?php endif; ?>
						<button type="button" class="vst-modal-close" data-vst-modal-close aria-label="<?php esc_attr_e( 'Kapat', 'velocity-storefront' ); ?>">
							<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
						</button>
					</div>
					<div class="vst-modal-body vst-sg-table"><?php echo wp_kses_post( $content ); ?></div>
				</div>
			</div>
		</div>
		<?php
	}
}
