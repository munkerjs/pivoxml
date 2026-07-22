<?php
/**
 * Elementor widget'ı: "Müşteri Yorumları" (velocity-testimonials).
 *
 * Müşteri yorumu kartları (avatar + ad + rol + yıldız + metin) responsive ızgarada — güven/dönüşüm.
 * Bağımsız (WooCommerce gerekmez). Saf render (JS yok).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Testimonials
 */
class VST_Widget_Testimonials extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-testimonials';
	}

	public function get_title() {
		return __( 'Müşteri Yorumları', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-testimonial';
	}

	public function get_keywords() {
		return array( 'velocity', 'yorum', 'testimonial', 'müşteri', 'referans', 'güven' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Müşteri Yorumları', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'text', array(
			'label'   => __( 'Yorum', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXTAREA,
			'rows'    => 3,
			'default' => __( 'Harika bir alışveriş deneyimiydi, ürünler çok kaliteli ve kargo hızlıydı.', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'rating', array(
			'label'   => __( 'Yıldız', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array( '5' => '★★★★★', '4' => '★★★★', '3' => '★★★', '2' => '★★', '1' => '★', '0' => __( 'Gizle', 'velocity-storefront' ) ),
			'default' => '5',
		) );
		$repeater->add_control( 'name', array(
			'label'   => __( 'Ad', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Ayşe K.', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'role', array(
			'label'   => __( 'Rol / alt bilgi', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Doğrulanmış müşteri', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'avatar', array(
			'label' => __( 'Avatar', 'velocity-storefront' ),
			'type'  => \Elementor\Controls_Manager::MEDIA,
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Yorumlar', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ name }}}',
			'default'     => array(
				array( 'name' => __( 'Ayşe K.', 'velocity-storefront' ), 'role' => __( 'Doğrulanmış müşteri', 'velocity-storefront' ), 'rating' => '5', 'text' => __( 'Ürünler çok kaliteli, kargo hızlıydı. Kesinlikle tavsiye ederim.', 'velocity-storefront' ) ),
				array( 'name' => __( 'Mehmet Y.', 'velocity-storefront' ), 'role' => __( 'Doğrulanmış müşteri', 'velocity-storefront' ), 'rating' => '5', 'text' => __( 'Sipariş verdikten sonra bir gün içinde elime ulaştı. Teşekkürler.', 'velocity-storefront' ) ),
				array( 'name' => __( 'Zeynep A.', 'velocity-storefront' ), 'role' => __( 'Doğrulanmış müşteri', 'velocity-storefront' ), 'rating' => '4', 'text' => __( 'Fiyat/performans çok iyi. Müşteri hizmetleri ilgiliydi.', 'velocity-storefront' ) ),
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
			'selectors'       => array( '{{WRAPPER}} .vst-testimonials' => '--cols: {{VALUE}};' ),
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
		<div class="vst-testimonials">
			<?php foreach ( $items as $item ) :
				$text = isset( $item['text'] ) ? (string) $item['text'] : '';
				if ( '' === trim( $text ) ) { continue; }
				$name   = isset( $item['name'] ) ? (string) $item['name'] : '';
				$role   = isset( $item['role'] ) ? (string) $item['role'] : '';
				$rating = isset( $item['rating'] ) ? max( 0, min( 5, (int) $item['rating'] ) ) : 0;
				$avatar = isset( $item['avatar']['url'] ) ? (string) $item['avatar']['url'] : '';
				?>
				<figure class="vst-testimonial">
					<?php if ( $rating > 0 ) : ?>
						<div class="vst-testimonial-stars" aria-label="<?php echo esc_attr( sprintf( __( '%d / 5 yıldız', 'velocity-storefront' ), $rating ) ); ?>">
							<?php echo esc_html( str_repeat( '★', $rating ) . str_repeat( '☆', 5 - $rating ) ); ?>
						</div>
					<?php endif; ?>
					<blockquote class="vst-testimonial-text"><?php echo esc_html( $text ); ?></blockquote>
					<figcaption class="vst-testimonial-foot">
						<?php if ( '' !== $avatar ) : ?><img class="vst-testimonial-avatar" src="<?php echo esc_url( $avatar ); ?>" alt="<?php echo esc_attr( $name ); ?>" loading="lazy" /><?php endif; ?>
						<span class="vst-testimonial-meta">
							<?php if ( '' !== $name ) : ?><span class="vst-testimonial-name"><?php echo esc_html( $name ); ?></span><?php endif; ?>
							<?php if ( '' !== $role ) : ?><span class="vst-testimonial-role"><?php echo esc_html( $role ); ?></span><?php endif; ?>
						</span>
					</figcaption>
				</figure>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
