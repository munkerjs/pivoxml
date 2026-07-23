<?php
/**
 * Elementor widget'ı: "İlerleme Çubuğu" (velocity-progress).
 *
 * Görünür olunca dolan yüzde çubukları (ör. "Müşteri memnuniyeti %98"). Repeater ile çoklu çubuk +
 * etiket + yüzde. Marka rengi otomatik. Bağımsız (kendi JS'i — görünürlükte animasyon).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Progress
 */
class VST_Widget_Progress extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-progress';
	}

	public function get_title() {
		return __( 'İlerleme Çubuğu', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-skill-bar';
	}

	public function get_keywords() {
		return array( 'velocity', 'ilerleme', 'progress', 'yüzde', 'bar', 'skill' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Çubuklar', 'velocity-storefront' ) ) );

		$rep = new \Elementor\Repeater();
		$rep->add_control( 'label', array(
			'label'   => __( 'Etiket', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Müşteri memnuniyeti', 'velocity-storefront' ),
		) );
		$rep->add_control( 'pct', array(
			'label'   => __( 'Yüzde (%)', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SLIDER,
			'range'   => array( 'px' => array( 'min' => 0, 'max' => 100 ) ),
			'default' => array( 'unit' => 'px', 'size' => 90 ),
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Öğeler', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $rep->get_controls(),
			'title_field' => '{{{ label }}} — {{{ pct.size }}}%',
			'default'     => array(
				array( 'label' => __( 'Müşteri memnuniyeti', 'velocity-storefront' ), 'pct' => array( 'unit' => 'px', 'size' => 98 ) ),
				array( 'label' => __( 'Zamanında teslimat', 'velocity-storefront' ), 'pct' => array( 'unit' => 'px', 'size' => 95 ) ),
				array( 'label' => __( 'Tekrar alışveriş oranı', 'velocity-storefront' ), 'pct' => array( 'unit' => 'px', 'size' => 80 ) ),
			),
		) );

		$this->add_control( 'show_pct', array(
			'label'        => __( 'Yüzdeyi göster', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_control( 'height', array(
			'label'     => __( 'Çubuk kalınlığı', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::SLIDER,
			'range'     => array( 'px' => array( 'min' => 4, 'max' => 32 ) ),
			'default'   => array( 'unit' => 'px', 'size' => 10 ),
			'selectors' => array( '{{WRAPPER}} .vst-progress-track' => 'height: {{SIZE}}{{UNIT}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = ( isset( $s['items'] ) && is_array( $s['items'] ) ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$show = ( isset( $s['show_pct'] ) && 'yes' === $s['show_pct'] );
		?>
		<div class="vst-progress-list">
			<?php foreach ( $items as $it ) :
				$label = isset( $it['label'] ) ? (string) $it['label'] : '';
				$pct   = isset( $it['pct']['size'] ) ? max( 0, min( 100, (float) $it['pct']['size'] ) ) : 0;
				?>
				<div class="vst-progress">
					<div class="vst-progress-head">
						<span class="vst-progress-label"><?php echo esc_html( $label ); ?></span>
						<?php if ( $show ) : ?><span class="vst-progress-pct"><?php echo esc_html( (string) $pct ); ?>%</span><?php endif; ?>
					</div>
					<div class="vst-progress-track">
						<span class="vst-progress-bar" data-pct="<?php echo esc_attr( (string) $pct ); ?>"></span>
					</div>
				</div>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
