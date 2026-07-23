<?php
/**
 * Elementor widget'ı: "Görsel Galeri" (velocity-gallery).
 *
 * Izgara görsel galerisi + isteğe bağlı lightbox (büyüterek göster). Sütun/oran/boşluk ayarlı.
 * Bağımsız (kendi hafif lightbox JS'i — üçüncü parti kütüphane yok).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Gallery
 */
class VST_Widget_Gallery extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-gallery';
	}

	public function get_title() {
		return __( 'Görsel Galeri', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-gallery-grid';
	}

	public function get_keywords() {
		return array( 'velocity', 'galeri', 'gallery', 'görsel', 'resim', 'lightbox', 'lookbook' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Galeri', 'velocity-storefront' ) ) );

		$this->add_control( 'images', array(
			'label'   => __( 'Görseller', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::GALLERY,
			'default' => array(),
		) );

		$this->add_responsive_control( 'columns', array(
			'label'          => __( 'Sütun sayısı', 'velocity-storefront' ),
			'type'           => \Elementor\Controls_Manager::SELECT,
			'options'        => array( '2' => '2', '3' => '3', '4' => '4', '5' => '5' ),
			'default'        => '3',
			'tablet_default' => '3',
			'mobile_default' => '2',
			'selectors'      => array( '{{WRAPPER}} .vst-gallery' => 'grid-template-columns: repeat({{VALUE}}, 1fr);' ),
		) );
		$this->add_control( 'ratio', array(
			'label'     => __( 'Görsel oranı', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::SELECT,
			'options'   => array(
				'1'    => __( 'Kare (1:1)', 'velocity-storefront' ),
				'0.75' => __( 'Yatay (4:3)', 'velocity-storefront' ),
				'1.33' => __( 'Dikey (3:4)', 'velocity-storefront' ),
				'auto' => __( 'Orijinal', 'velocity-storefront' ),
			),
			'default'   => '1',
			'selectors' => array( '{{WRAPPER}} .vst-gallery-item' => 'aspect-ratio: {{VALUE}};' ),
		) );
		$this->add_responsive_control( 'gap', array(
			'label'     => __( 'Boşluk', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::SLIDER,
			'range'     => array( 'px' => array( 'min' => 0, 'max' => 40 ) ),
			'default'   => array( 'unit' => 'px', 'size' => 12 ),
			'selectors' => array( '{{WRAPPER}} .vst-gallery' => 'gap: {{SIZE}}{{UNIT}};' ),
		) );
		$this->add_control( 'lightbox', array(
			'label'        => __( 'Tıklayınca büyüt (lightbox)', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s      = $this->get_settings_for_display();
		$images = ( isset( $s['images'] ) && is_array( $s['images'] ) ) ? $s['images'] : array();
		if ( empty( $images ) ) {
			return;
		}
		$lightbox = ( isset( $s['lightbox'] ) && 'yes' === $s['lightbox'] );
		?>
		<div class="vst-gallery" data-lightbox="<?php echo $lightbox ? 'yes' : 'no'; ?>">
			<?php foreach ( $images as $img ) :
				$id  = isset( $img['id'] ) ? (int) $img['id'] : 0;
				$src = '';
				$full = isset( $img['url'] ) ? (string) $img['url'] : '';
				if ( $id ) {
					$thumb = wp_get_attachment_image_url( $id, 'large' );
					if ( $thumb ) {
						$src = $thumb;
					}
					$big = wp_get_attachment_image_url( $id, 'full' );
					if ( $big ) {
						$full = $big;
					}
				}
				if ( '' === $src ) {
					$src = $full;
				}
				if ( '' === $src ) {
					continue;
				}
				$alt = $id ? (string) get_post_meta( $id, '_wp_attachment_image_alt', true ) : '';
				?>
				<?php if ( $lightbox ) : ?>
					<button type="button" class="vst-gallery-item" data-full="<?php echo esc_url( $full ); ?>" aria-label="<?php esc_attr_e( 'Görseli büyüt', 'velocity-storefront' ); ?>">
						<img src="<?php echo esc_url( $src ); ?>" alt="<?php echo esc_attr( $alt ); ?>" loading="lazy" />
					</button>
				<?php else : ?>
					<span class="vst-gallery-item">
						<img src="<?php echo esc_url( $src ); ?>" alt="<?php echo esc_attr( $alt ); ?>" loading="lazy" />
					</span>
				<?php endif; ?>
			<?php endforeach; ?>
		</div>
		<?php
	}
}
