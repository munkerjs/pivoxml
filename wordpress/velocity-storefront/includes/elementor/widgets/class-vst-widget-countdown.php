<?php
/**
 * Elementor widget'ı: "Geri Sayım" (velocity-countdown).
 *
 * Bir hedef tarihe kalan gün/saat/dakika/saniyeyi gösterir (kampanya/aciliyet). Hedef, sitenin
 * saat dilimine göre UTC epoch (ms) olarak basılır → tarayıcı saat diliminden bağımsız doğru.
 * Süre dolunca opsiyonel "bitti" metni. Tik'i assets/widgets.js yürütür.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Countdown
 */
class VST_Widget_Countdown extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-countdown';
	}

	public function get_title() {
		return __( 'Geri Sayım', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-countdown';
	}

	public function get_keywords() {
		return array( 'velocity', 'geri sayım', 'countdown', 'sayaç', 'kampanya', 'timer' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Geri Sayım', 'velocity-storefront' ) )
		);

		$this->add_control(
			'title',
			array(
				'label'       => __( 'Başlık', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => __( 'Kampanya Bitişine', 'velocity-storefront' ),
				'placeholder' => __( 'Başlık (boş bırakılabilir)', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'deadline',
			array(
				'label'       => __( 'Hedef tarih/saat', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::DATE_TIME,
				'default'     => '',
				'description' => __( 'Sitenin saat dilimine göre. Geçmiş/boşsa geri sayım çalışmaz.', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'expired_text',
			array(
				'label'       => __( 'Süre dolunca metin', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => __( 'Kampanya sona erdi', 'velocity-storefront' ),
				'placeholder' => __( 'Boşsa sayaç 00’da kalır', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'align',
			array(
				'label'   => __( 'Hizalama', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::CHOOSE,
				'options' => array(
					'left'   => array( 'title' => __( 'Sol', 'velocity-storefront' ), 'icon' => 'eicon-text-align-left' ),
					'center' => array( 'title' => __( 'Orta', 'velocity-storefront' ), 'icon' => 'eicon-text-align-center' ),
				),
				'default' => 'left',
				'toggle'  => false,
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$title = isset( $s['title'] ) ? trim( (string) $s['title'] ) : '';
		$align = ( isset( $s['align'] ) && 'center' === $s['align'] ) ? 'center' : 'left';

		// Hedefi sitenin saat dilimine göre UTC epoch (ms) yap → tarayıcı tz'sinden bağımsız doğru.
		$ms = 0;
		$deadline = isset( $s['deadline'] ) ? trim( (string) $s['deadline'] ) : '';
		if ( '' !== $deadline ) {
			try {
				$dt = new DateTime( $deadline, function_exists( 'wp_timezone' ) ? wp_timezone() : null );
				$ms = $dt->getTimestamp() * 1000;
			} catch ( Exception $e ) {
				$ms = 0;
			}
		}

		$units = array(
			'd' => __( 'Gün', 'velocity-storefront' ),
			'h' => __( 'Saat', 'velocity-storefront' ),
			'm' => __( 'Dakika', 'velocity-storefront' ),
			's' => __( 'Saniye', 'velocity-storefront' ),
		);
		?>
		<div class="vst-countdown-wrap">
			<?php if ( '' !== $title ) : ?>
				<h3 class="vst-cd-title"><?php echo esc_html( $title ); ?></h3>
			<?php endif; ?>
			<div class="vst-countdown" data-align="<?php echo esc_attr( $align ); ?>"<?php echo $ms ? ' data-deadline="' . esc_attr( (string) $ms ) . '"' : ''; ?> data-expired="<?php echo esc_attr( isset( $s['expired_text'] ) ? (string) $s['expired_text'] : '' ); ?>">
				<?php foreach ( $units as $u => $label ) : ?>
					<div class="vst-cd-unit">
						<span class="vst-cd-num" data-u="<?php echo esc_attr( $u ); ?>">00</span>
						<span class="vst-cd-lbl"><?php echo esc_html( $label ); ?></span>
					</div>
				<?php endforeach; ?>
			</div>
		</div>
		<?php
	}
}
