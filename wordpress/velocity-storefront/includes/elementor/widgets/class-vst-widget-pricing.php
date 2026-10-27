<?php
/**
 * Elementor widget'ı: "Fiyat Tabloları" (velocity-pricing).
 *
 * Fiyat/plan kartları (başlık + fiyat + özellik listesi + buton) responsive ızgarada; "öne çıkan"
 * vurgusu. Saf render (JS yok). Bağımsız.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Pricing
 */
class VST_Widget_Pricing extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-pricing';
	}

	public function get_title() {
		return __( 'Fiyat Tabloları', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-price-table';
	}

	public function get_keywords() {
		return array( 'velocity', 'fiyat', 'pricing', 'plan', 'tablo', 'paket' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Fiyat Tabloları', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'title', array(
			'label'   => __( 'Plan adı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Standart', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'price', array(
			'label'   => __( 'Fiyat', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => '₺199',
		) );
		$repeater->add_control( 'period', array(
			'label'   => __( 'Periyot', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( '/ ay', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'features', array(
			'label'       => __( 'Özellikler (satır başına bir)', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::TEXTAREA,
			'rows'        => 5,
			'default'     => __( "Sınırsız ürün\nÖncelikli destek\nÜcretsiz kargo", 'velocity-storefront' ),
		) );
		$repeater->add_control( 'button_text', array(
			'label'   => __( 'Buton metni', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Seç', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'button_link', array(
			'label'       => __( 'Buton bağlantısı', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::URL,
			'placeholder' => 'https://…',
			'default'     => array( 'url' => '#' ),
		) );
		$repeater->add_control( 'featured', array(
			'label'        => __( 'Öne çıkan', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Planlar', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ title }}}',
			'default'     => array(
				array( 'title' => __( 'Başlangıç', 'velocity-storefront' ), 'price' => '₺99', 'period' => __( '/ ay', 'velocity-storefront' ), 'features' => __( "10 ürün\nE-posta destek", 'velocity-storefront' ), 'button_text' => __( 'Seç', 'velocity-storefront' ) ),
				array( 'title' => __( 'Standart', 'velocity-storefront' ), 'price' => '₺199', 'period' => __( '/ ay', 'velocity-storefront' ), 'features' => __( "Sınırsız ürün\nÖncelikli destek\nÜcretsiz kargo", 'velocity-storefront' ), 'button_text' => __( 'Seç', 'velocity-storefront' ), 'featured' => 'yes' ),
				array( 'title' => __( 'Kurumsal', 'velocity-storefront' ), 'price' => '₺399', 'period' => __( '/ ay', 'velocity-storefront' ), 'features' => __( "Her şey dahil\nÖncelikli destek\nÖzel hesap yöneticisi", 'velocity-storefront' ), 'button_text' => __( 'Seç', 'velocity-storefront' ) ),
			),
		) );

		$this->add_responsive_control( 'columns', array(
			'label'           => __( 'Sütun sayısı', 'velocity-storefront' ),
			'type'            => \Elementor\Controls_Manager::NUMBER,
			'min'             => 1,
			'max'             => 4,
			'step'            => 1,
			'default'         => 3,
			'desktop_default' => 3,
			'tablet_default'  => 2,
			'mobile_default'  => 1,
			'selectors'       => array( '{{WRAPPER}} .vst-pricing' => '--cols: {{VALUE}};' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = isset( $s['items'] ) && is_array( $s['items'] ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		?>
		<div class="vst-pricing">
			<?php foreach ( $items as $i => $item ) :
				$title = isset( $item['title'] ) ? (string) $item['title'] : '';
				if ( '' === trim( $title ) ) { continue; }
				$featured = ( isset( $item['featured'] ) && 'yes' === $item['featured'] ) ? ' is-featured' : '';
				$feats = array_filter( array_map( 'trim', preg_split( '/\r\n|\r|\n/', (string) ( $item['features'] ?? '' ) ) ) );
				$btn_ok = ( ! empty( $item['button_text'] ) && ! empty( $item['button_link']['url'] ) );
				?>
				<div class="vst-price-card<?php echo esc_attr( $featured ); ?>">
					<div class="vst-price-title"><?php echo esc_html( $title ); ?></div>
					<div class="vst-price-amount"><span class="vst-price-num"><?php echo esc_html( (string) ( $item['price'] ?? '' ) ); ?></span> <span class="vst-price-period"><?php echo esc_html( (string) ( $item['period'] ?? '' ) ); ?></span></div>
					<?php if ( ! empty( $feats ) ) : ?>
						<ul class="vst-price-feats">
							<?php foreach ( $feats as $f ) : ?><li><?php echo esc_html( $f ); ?></li><?php endforeach; ?>
						</ul>
					<?php endif; ?>
					<?php if ( $btn_ok ) :
						$key = 'price_btn_' . $i;
						$this->add_link_attributes( $key, $item['button_link'] );
						$this->add_render_attribute( $key, 'class', 'vst-price-btn' );
						?>
						<a <?php echo $this->get_render_attribute_string( $key ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>><?php echo esc_html( (string) $item['button_text'] ); ?></a>
					<?php endif; ?>
				</div>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
