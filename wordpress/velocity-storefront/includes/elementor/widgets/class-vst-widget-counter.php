<?php
/**
 * Elementor widget'ı: "Sayı Sayacı" (velocity-counter).
 *
 * Görünür olunca yukarı sayan istatistik bandı (ör. "10.000+ mutlu müşteri · 4.9 puan · 24s kargo").
 * Repeater ile çoklu öğe + ikon + ön/son ek + etiket. Marka rengi otomatik. Bağımsız (kendi JS'i).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Counter
 */
class VST_Widget_Counter extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-counter';
	}

	public function get_title() {
		return __( 'Sayı Sayacı', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-counter';
	}

	public function get_keywords() {
		return array( 'velocity', 'sayaç', 'counter', 'istatistik', 'sayı', 'number' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Sayaçlar', 'velocity-storefront' ) ) );

		$rep = new \Elementor\Repeater();
		$rep->add_control( 'icon', array(
			'label' => __( 'İkon', 'velocity-storefront' ),
			'type'  => \Elementor\Controls_Manager::ICONS,
		) );
		$rep->add_control( 'to', array(
			'label'   => __( 'Sayı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::NUMBER,
			'default' => 1000,
		) );
		$rep->add_control( 'prefix', array(
			'label' => __( 'Ön ek', 'velocity-storefront' ),
			'type'  => \Elementor\Controls_Manager::TEXT,
		) );
		$rep->add_control( 'suffix', array(
			'label'       => __( 'Son ek', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::TEXT,
			'placeholder' => '+ , % , ...',
			'default'     => '+',
		) );
		$rep->add_control( 'label', array(
			'label'   => __( 'Etiket', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Mutlu müşteri', 'velocity-storefront' ),
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Öğeler', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $rep->get_controls(),
			'title_field' => '{{{ prefix }}}{{{ to }}}{{{ suffix }}} — {{{ label }}}',
			'default'     => array(
				array( 'to' => 10000, 'suffix' => '+', 'label' => __( 'Mutlu müşteri', 'velocity-storefront' ) ),
				array( 'to' => 4.9, 'suffix' => '', 'label' => __( 'Ortalama puan', 'velocity-storefront' ) ),
				array( 'to' => 24, 'suffix' => 's', 'label' => __( 'Hızlı kargo', 'velocity-storefront' ) ),
				array( 'to' => 100, 'suffix' => '%', 'label' => __( 'Güvenli ödeme', 'velocity-storefront' ) ),
			),
		) );

		$this->add_responsive_control( 'columns', array(
			'label'   => __( 'Sütun sayısı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array( '2' => '2', '3' => '3', '4' => '4' ),
			'default' => '4',
			'tablet_default' => '2',
			'mobile_default' => '2',
			'selectors' => array( '{{WRAPPER}} .vst-counters' => 'grid-template-columns: repeat({{VALUE}}, minmax(0, 1fr));' ),
		) );
		$this->add_control( 'decimals', array(
			'label'   => __( 'Ondalık basamak', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::NUMBER,
			'min'     => 0,
			'max'     => 2,
			'default' => 0,
			'description' => __( 'Puan gibi ondalıklı sayılar için 1 seçin.', 'velocity-storefront' ),
		) );
		$this->add_control( 'duration', array(
			'label'   => __( 'Animasyon süresi (ms)', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::NUMBER,
			'min'     => 400,
			'max'     => 5000,
			'default' => 1600,
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = ( isset( $s['items'] ) && is_array( $s['items'] ) ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$dec = isset( $s['decimals'] ) ? max( 0, min( 2, (int) $s['decimals'] ) ) : 0;
		$dur = isset( $s['duration'] ) ? max( 400, (int) $s['duration'] ) : 1600;
		?>
		<div class="vst-counters">
			<?php foreach ( $items as $it ) :
				$to     = isset( $it['to'] ) ? (float) $it['to'] : 0;
				$prefix = isset( $it['prefix'] ) ? (string) $it['prefix'] : '';
				$suffix = isset( $it['suffix'] ) ? (string) $it['suffix'] : '';
				$label  = isset( $it['label'] ) ? (string) $it['label'] : '';
				?>
				<div class="vst-counter">
					<?php if ( ! empty( $it['icon']['value'] ) ) : ?>
						<span class="vst-counter-icon"><?php \Elementor\Icons_Manager::render_icon( $it['icon'], array( 'aria-hidden' => 'true' ) ); ?></span>
					<?php endif; ?>
					<div class="vst-counter-value">
						<?php if ( '' !== $prefix ) : ?><span class="vst-counter-affix"><?php echo esc_html( $prefix ); ?></span><?php endif; ?>
						<span class="vst-counter-num" data-to="<?php echo esc_attr( (string) $to ); ?>" data-dec="<?php echo esc_attr( (string) $dec ); ?>" data-dur="<?php echo esc_attr( (string) $dur ); ?>"><?php echo esc_html( number_format_i18n( $to, $dec ) ); ?></span>
						<?php if ( '' !== $suffix ) : ?><span class="vst-counter-affix"><?php echo esc_html( $suffix ); ?></span><?php endif; ?>
					</div>
					<?php if ( '' !== $label ) : ?><div class="vst-counter-label"><?php echo esc_html( $label ); ?></div><?php endif; ?>
				</div>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
