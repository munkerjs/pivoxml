<?php
/**
 * Elementor widget'ı: "Sekmeli Ürünler" (velocity-products-tabs).
 *
 * Birden çok sekme; her sekme ayrı bir kaynağın (çok satan/yeni/indirim/belirli ID) ürün vitrinini
 * temanın kartlarıyla gösterir. Sekme geçişi assets/widgets.js ile (JS yoksa ilk sekme görünür —
 * progressive enhancement). Render VST_Carousel::showcase ile PAYLAŞILIR.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Products_Tabs
 */
class VST_Widget_Products_Tabs extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-products-tabs';
	}

	public function get_title() {
		return __( 'Sekmeli Ürünler', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-tabs';
	}

	public function get_keywords() {
		return array( 'velocity', 'sekme', 'tabs', 'ürün', 'product', 'vitrin', 'woocommerce' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE, VST_Carousel::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE, VST_Carousel::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Sekmeli Ürünler', 'velocity-storefront' ) )
		);

		$this->add_control(
			'title',
			array(
				'label'       => __( 'Başlık', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => __( 'Bölüm başlığı (boş bırakılabilir)', 'velocity-storefront' ),
			)
		);

		$repeater = new \Elementor\Repeater();

		$repeater->add_control(
			'label',
			array(
				'label'   => __( 'Sekme adı', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::TEXT,
				'default' => __( 'Çok Satanlar', 'velocity-storefront' ),
			)
		);

		$repeater->add_control(
			'source',
			array(
				'label'   => __( 'Kaynak', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::SELECT,
				'options' => $this->vst_source_options(),
				'default' => 'best_selling',
			)
		);

		$repeater->add_control(
			'category',
			array(
				'label'       => __( 'Kategori (slug)', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => 'lazer-toner',
				'condition'   => array( 'source' => 'category' ),
			)
		);

		$repeater->add_control(
			'ids',
			array(
				'label'       => __( 'Ürün ID’leri', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '12, 44, 90',
				'description' => __( 'Yalnız “Belirli ürünler” kaynağında.', 'velocity-storefront' ),
				'condition'   => array( 'source' => 'ids' ),
			)
		);

		$this->add_control(
			'tabs',
			array(
				'label'       => __( 'Sekmeler', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::REPEATER,
				'fields'      => $repeater->get_controls(),
				'title_field' => '{{{ label }}}',
				'default'     => array(
					array( 'label' => __( 'Çok Satanlar', 'velocity-storefront' ), 'source' => 'best_selling', 'ids' => '' ),
					array( 'label' => __( 'Yeni Ürünler', 'velocity-storefront' ), 'source' => 'recent', 'ids' => '' ),
					array( 'label' => __( 'Fırsatlar', 'velocity-storefront' ), 'source' => 'sale', 'ids' => '' ),
				),
			)
		);

		$this->add_control(
			'layout',
			array(
				'label'   => __( 'Düzen', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::CHOOSE,
				'options' => array(
					'carousel' => array( 'title' => __( 'Carousel', 'velocity-storefront' ), 'icon' => 'eicon-slider-push' ),
					'grid'     => array( 'title' => __( 'Izgara', 'velocity-storefront' ), 'icon' => 'eicon-products-grid' ),
				),
				'default' => 'carousel',
				'toggle'  => false,
			)
		);

		$this->add_control(
			'limit',
			array(
				'label'   => __( 'Sekme başına ürün', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::NUMBER,
				'min'     => 1,
				'max'     => 48,
				'step'    => 1,
				'default' => 8,
			)
		);

		$this->add_responsive_control(
			'columns',
			array(
				'label'           => __( 'Sütun sayısı', 'velocity-storefront' ),
				'type'            => \Elementor\Controls_Manager::NUMBER,
				'min'             => 1,
				'max'             => 8,
				'step'            => 1,
				'default'         => 6,
				'desktop_default' => 6,
				'tablet_default'  => 3,
				'mobile_default'  => 2,
				'selectors'       => array(
					'{{WRAPPER}} .vst-carousel' => '--cols: {{VALUE}};',
				),
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		if ( ! class_exists( 'VST_Carousel' ) ) {
			return;
		}
		$s    = $this->get_settings_for_display();
		$tabs = isset( $s['tabs'] ) && is_array( $s['tabs'] ) ? $s['tabs'] : array();
		if ( empty( $tabs ) ) {
			return;
		}
		$title  = isset( $s['title'] ) ? trim( (string) $s['title'] ) : '';
		$layout = ( isset( $s['layout'] ) && 'grid' === $s['layout'] ) ? 'grid' : 'carousel';
		$limit  = isset( $s['limit'] ) ? (int) $s['limit'] : 8;
		$cols   = isset( $s['columns'] ) ? (int) $s['columns'] : 6;
		?>
		<div class="vst-ptabs">
			<?php if ( '' !== $title ) : ?>
				<h2 class="vst-carousel-title" style="margin:0 0 16px;"><?php echo esc_html( $title ); ?></h2>
			<?php endif; ?>
			<div class="vst-ptabs-nav" role="tablist">
				<?php foreach ( $tabs as $i => $tab ) : ?>
					<button type="button" class="vst-ptabs-tab<?php echo 0 === $i ? ' is-active' : ''; ?>" role="tab" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>">
						<?php echo esc_html( isset( $tab['label'] ) ? (string) $tab['label'] : sprintf( __( 'Sekme %d', 'velocity-storefront' ), $i + 1 ) ); ?>
					</button>
				<?php endforeach; ?>
			</div>
			<div class="vst-ptabs-panels">
				<?php
				foreach ( $tabs as $i => $tab ) {
					$ids = array();
					if ( ! empty( $tab['ids'] ) ) {
						$ids = array_values( array_filter( array_map( 'absint', explode( ',', (string) $tab['ids'] ) ) ) );
					}
					echo '<div class="vst-ptabs-panel' . ( 0 === $i ? ' is-active' : '' ) . '">';
					echo VST_Carousel::showcase( // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- tema kartı HTML'i.
						array(
							'title'   => '',
							'source'  => isset( $tab['source'] ) ? (string) $tab['source'] : 'best_selling',
							'ids'      => $ids,
							'category' => isset( $tab['category'] ) ? (string) $tab['category'] : '',
							'limit'    => $limit,
							'columns' => $cols,
							'layout'  => $layout,
						)
					);
					echo '</div>';
				}
				?>
			</div>
		</div>
		<?php
	}
}
