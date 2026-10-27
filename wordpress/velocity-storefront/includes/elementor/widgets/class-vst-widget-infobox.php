<?php
/**
 * Elementor widget'ı: "Fayda Kutuları" (velocity-infobox).
 *
 * İkon + başlık + metin kutularını (tekrarlayıcı) responsive ızgarada gösterir. Güven rozetleri,
 * avantaj şeridi, "neden biz" bölümleri için. WooCommerce'ye bağımlı değil.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Infobox
 */
class VST_Widget_Infobox extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-infobox';
	}

	public function get_title() {
		return __( 'Fayda Kutuları', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-info-box';
	}

	public function get_keywords() {
		return array( 'velocity', 'fayda', 'avantaj', 'ikon', 'icon', 'box', 'usp', 'feature' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Fayda Kutuları', 'velocity-storefront' ) )
		);

		$repeater = new \Elementor\Repeater();

		$repeater->add_control(
			'icon',
			array(
				'label'   => __( 'İkon', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::ICONS,
				'default' => array(
					'value'   => 'fas fa-truck',
					'library' => 'fa-solid',
				),
			)
		);

		$repeater->add_control(
			'title',
			array(
				'label'   => __( 'Başlık', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXT,
				'default' => __( 'Hızlı Kargo', 'velocity-storefront' ),
			)
		);

		$repeater->add_control(
			'text',
			array(
				'label'   => __( 'Metin', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXTAREA,
				'rows'    => 3,
				'default' => __( 'Kargo süresi ve ücreti ürün sayfasında yazar.', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'items',
			array(
				'label'       => __( 'Kutular', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::REPEATER,
				'fields'      => $repeater->get_controls(),
				'title_field' => '{{{ title }}}',
				'default'     => array(
					array(
						'icon'  => array( 'value' => 'fas fa-truck', 'library' => 'fa-solid' ),
						'title' => __( 'Kargo', 'velocity-storefront' ),
						'text'  => __( 'Kargo süresi ve ücreti ürün sayfasında yazar.', 'velocity-storefront' ),
					),
					array(
						'icon'  => array( 'value' => 'fas fa-shield-alt', 'library' => 'fa-solid' ),
						'title' => __( 'Güvenli Ödeme', 'velocity-storefront' ),
						'text'  => __( 'SSL korumalı, 256-bit şifreli ödeme.', 'velocity-storefront' ),
					),
					array(
						'icon'  => array( 'value' => 'fas fa-undo', 'library' => 'fa-solid' ),
						'title' => __( 'Kolay İade', 'velocity-storefront' ),
						'text'  => __( 'İade koşulları sayfamızda yazılıdır.', 'velocity-storefront' ),
					),
				),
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

		$this->add_responsive_control(
			'columns',
			array(
				'label'           => __( 'Sütun sayısı', 'velocity-storefront' ),
				'type'            => \Elementor\Controls_Manager::NUMBER,
				'min'             => 1,
				'max'             => 6,
				'step'            => 1,
				'default'         => 3,
				'desktop_default' => 3,
				'tablet_default'  => 2,
				'mobile_default'  => 1,
				'selectors'       => array(
					'{{WRAPPER}} .vst-infoboxes' => '--cols: {{VALUE}};',
				),
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = isset( $s['items'] ) && is_array( $s['items'] ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$align = ( isset( $s['align'] ) && 'center' === $s['align'] ) ? 'center' : 'left';
		?>
		<div class="vst-infoboxes" data-align="<?php echo esc_attr( $align ); ?>">
			<?php
			foreach ( $items as $item ) {
				$title = isset( $item['title'] ) ? (string) $item['title'] : '';
				$text  = isset( $item['text'] ) ? (string) $item['text'] : '';
				?>
				<div class="vst-infobox">
					<?php if ( ! empty( $item['icon']['value'] ) ) : ?>
						<span class="vst-infobox-icon">
							<?php \Elementor\Icons_Manager::render_icon( $item['icon'], array( 'aria-hidden' => 'true' ) ); ?>
						</span>
					<?php endif; ?>
					<?php if ( '' !== $title ) : ?>
						<h3 class="vst-infobox-title"><?php echo esc_html( $title ); ?></h3>
					<?php endif; ?>
					<?php if ( '' !== $text ) : ?>
						<div class="vst-infobox-text"><?php echo wp_kses_post( wpautop( $text ) ); ?></div>
					<?php endif; ?>
				</div>
				<?php
			}
			?>
		</div>
		<?php
	}
}
