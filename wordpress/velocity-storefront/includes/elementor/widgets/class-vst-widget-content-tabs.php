<?php
/**
 * Elementor widget'ı: "İçerik Sekmeleri" (velocity-content-tabs).
 *
 * Çok sekmeli serbest içerik (her sekme WYSIWYG). Sekme geçişi assets/widgets.js (Sekmeli Ürünler
 * ile aynı .vst-ptabs motoru; JS yoksa ilk sekme görünür). Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Content_Tabs
 */
class VST_Widget_Content_Tabs extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-content-tabs';
	}

	public function get_title() {
		return __( 'İçerik Sekmeleri', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-tabs';
	}

	public function get_keywords() {
		return array( 'velocity', 'sekme', 'tabs', 'içerik', 'tab' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'İçerik Sekmeleri', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'label', array(
			'label'   => __( 'Sekme adı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Sekme', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'content', array(
			'label'   => __( 'İçerik', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::WYSIWYG,
			'default' => '<p>' . __( 'Sekme içeriği buraya.', 'velocity-storefront' ) . '</p>',
		) );

		$this->add_control( 'tabs', array(
			'label'       => __( 'Sekmeler', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ label }}}',
			'default'     => array(
				array( 'label' => __( 'Açıklama', 'velocity-storefront' ), 'content' => '<p>' . __( 'Ürün açıklaması buraya.', 'velocity-storefront' ) . '</p>' ),
				array( 'label' => __( 'Teslimat', 'velocity-storefront' ), 'content' => '<p>' . __( 'Kargo ve teslimat bilgisi.', 'velocity-storefront' ) . '</p>' ),
			),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s    = $this->get_settings_for_display();
		$tabs = isset( $s['tabs'] ) && is_array( $s['tabs'] ) ? $s['tabs'] : array();
		if ( empty( $tabs ) ) {
			return;
		}
		?>
		<div class="vst-ptabs">
			<div class="vst-ptabs-nav" role="tablist">
				<?php foreach ( $tabs as $i => $tab ) : ?>
					<button type="button" class="vst-ptabs-tab<?php echo 0 === $i ? ' is-active' : ''; ?>" role="tab" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>">
						<?php echo esc_html( isset( $tab['label'] ) ? (string) $tab['label'] : sprintf( __( 'Sekme %d', 'velocity-storefront' ), $i + 1 ) ); ?>
					</button>
				<?php endforeach; ?>
			</div>
			<div class="vst-ptabs-panels">
				<?php foreach ( $tabs as $i => $tab ) : ?>
					<div class="vst-ptabs-panel<?php echo 0 === $i ? ' is-active' : ''; ?>">
						<div class="vst-text"><?php echo wp_kses_post( isset( $tab['content'] ) ? (string) $tab['content'] : '' ); ?></div>
					</div>
				<?php endforeach; ?>
			</div>
		</div>
		<?php
	}
}
