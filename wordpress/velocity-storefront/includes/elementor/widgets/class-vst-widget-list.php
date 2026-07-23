<?php
/**
 * Elementor widget'ı: "Liste" (velocity-list).
 *
 * İkonlu madde listesi (ör. ürün özellikleri, avantajlar). Repeater ile ikon + metin + opsiyonel
 * bağlantı; 1-2 sütun. Marka rengi otomatik ikon. Bağımsız, JS'siz.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_List
 */
class VST_Widget_List extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-list';
	}

	public function get_title() {
		return __( 'Liste', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-bullet-list';
	}

	public function get_keywords() {
		return array( 'velocity', 'liste', 'list', 'ikon', 'madde', 'özellik' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Liste', 'velocity-storefront' ) ) );

		$rep = new \Elementor\Repeater();
		$rep->add_control( 'icon', array(
			'label'   => __( 'İkon', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::ICONS,
			'default' => array( 'value' => 'fas fa-check', 'library' => 'fa-solid' ),
		) );
		$rep->add_control( 'text', array(
			'label'   => __( 'Metin', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Liste maddesi', 'velocity-storefront' ),
		) );
		$rep->add_control( 'link', array(
			'label'       => __( 'Bağlantı (opsiyonel)', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Maddeler', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $rep->get_controls(),
			'title_field' => '{{{ text }}}',
			'default'     => array(
				array( 'text' => __( 'Ücretsiz ve hızlı kargo', 'velocity-storefront' ), 'icon' => array( 'value' => 'fas fa-truck', 'library' => 'fa-solid' ) ),
				array( 'text' => __( '14 gün koşulsuz iade', 'velocity-storefront' ), 'icon' => array( 'value' => 'fas fa-undo', 'library' => 'fa-solid' ) ),
				array( 'text' => __( 'Güvenli ödeme altyapısı', 'velocity-storefront' ), 'icon' => array( 'value' => 'fas fa-shield-alt', 'library' => 'fa-solid' ) ),
				array( 'text' => __( '7/24 müşteri desteği', 'velocity-storefront' ), 'icon' => array( 'value' => 'fas fa-headset', 'library' => 'fa-solid' ) ),
			),
		) );

		$this->add_responsive_control( 'columns', array(
			'label'     => __( 'Sütun sayısı', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::SELECT,
			'options'   => array( '1' => '1', '2' => '2' ),
			'default'   => '1',
			'selectors' => array( '{{WRAPPER}} .vst-list' => 'grid-template-columns: repeat({{VALUE}}, minmax(0,1fr));' ),
		) );
		$this->add_control( 'divider', array(
			'label'        => __( 'Maddeler arası çizgi', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = ( isset( $s['items'] ) && is_array( $s['items'] ) ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$divider = ( isset( $s['divider'] ) && 'yes' === $s['divider'] ) ? ' vst-list--divided' : '';
		?>
		<ul class="vst-list<?php echo esc_attr( $divider ); ?>">
			<?php foreach ( $items as $i => $it ) :
				$text = isset( $it['text'] ) ? (string) $it['text'] : '';
				if ( '' === trim( $text ) ) {
					continue;
				}
				$has_link = ! empty( $it['link']['url'] );
				$tag      = $has_link ? 'a' : 'span';
				$key      = 'link_' . $i;
				if ( $has_link ) {
					$this->add_render_attribute( $key, 'class', 'vst-list-text' );
					$this->add_link_attributes( $key, $it['link'] );
				}
				?>
				<li class="vst-list-item">
					<?php if ( ! empty( $it['icon']['value'] ) ) : ?>
						<span class="vst-list-icon"><?php \Elementor\Icons_Manager::render_icon( $it['icon'], array( 'aria-hidden' => 'true' ) ); ?></span>
					<?php endif; ?>
					<?php if ( $has_link ) : ?>
						<a <?php echo $this->get_render_attribute_string( $key ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>><?php echo esc_html( $text ); ?></a>
					<?php else : ?>
						<span class="vst-list-text"><?php echo esc_html( $text ); ?></span>
					<?php endif; ?>
				</li>
			<?php endforeach; ?>
		</ul>
		<?php
	}
}
