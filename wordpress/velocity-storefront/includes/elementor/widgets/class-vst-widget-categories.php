<?php
/**
 * Elementor widget'ı: "Kategori Vitrini" (velocity-categories).
 *
 * Ürün kategorilerini görsel + ad (+ opsiyonel ürün sayısı) kartlarıyla responsive ızgarada
 * gösterir. WooCommerce yoksa sessizce boş döner.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Categories
 */
class VST_Widget_Categories extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-categories';
	}

	public function get_title() {
		return __( 'Kategori Vitrini', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-product-categories';
	}

	public function get_keywords() {
		return array( 'velocity', 'kategori', 'category', 'vitrin', 'woocommerce' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {

		$this->start_controls_section(
			'section_content',
			array( 'label' => __( 'Kategori Vitrini', 'velocity-storefront' ) )
		);

		$this->add_control(
			'title',
			array(
				'label'       => __( 'Başlık', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => __( 'Kategoriler', 'velocity-storefront' ),
				'placeholder' => __( 'Bölüm başlığı (boş bırakılabilir)', 'velocity-storefront' ),
			)
		);

		$this->add_control(
			'source',
			array(
				'label'   => __( 'Kaynak', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::SELECT,
				'options' => array(
					'all'       => __( 'Tüm kategoriler', 'velocity-storefront' ),
					'top_level' => __( 'Yalnız üst kategoriler', 'velocity-storefront' ),
					'ids'       => __( 'Belirli kategoriler (ID)', 'velocity-storefront' ),
				),
				'default' => 'top_level',
			)
		);

		$this->add_control(
			'ids',
			array(
				'label'       => __( 'Kategori ID’leri', 'velocity-storefront' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '15, 22, 30',
				'description' => __( 'Yalnız “Belirli kategoriler” kaynağında (virgülle ayır).', 'velocity-storefront' ),
				'condition'   => array( 'source' => 'ids' ),
			)
		);

		$this->add_control(
			'orderby',
			array(
				'label'     => __( 'Sırala', 'velocity-storefront' ),
				'type'      => \Elementor\Controls_Manager::SELECT,
				'options'   => array(
					'count' => __( 'Ürün sayısı (çoktan aza)', 'velocity-storefront' ),
					'name'  => __( 'İsim (A→Z)', 'velocity-storefront' ),
				),
				'default'   => 'count',
				'condition' => array( 'source!' => 'ids' ),
			)
		);

		$this->add_control(
			'limit',
			array(
				'label'   => __( 'Kategori sayısı', 'velocity-storefront' ),
				'type'    => \Elementor\Controls_Manager::NUMBER,
				'min'     => 1,
				'max'     => 48,
				'step'    => 1,
				'default' => 8,
			)
		);

		$this->add_control(
			'show_count',
			array(
				'label'        => __( 'Ürün sayısını göster', 'velocity-storefront' ),
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'label_on'     => __( 'Evet', 'velocity-storefront' ),
				'label_off'    => __( 'Hayır', 'velocity-storefront' ),
				'return_value' => 'yes',
				'default'      => 'yes',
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
				'default'         => 4,
				'desktop_default' => 4,
				'tablet_default'  => 3,
				'mobile_default'  => 2,
				'selectors'       => array(
					'{{WRAPPER}} .vst-cats' => '--cols: {{VALUE}};',
				),
			)
		);

		$this->end_controls_section();
	}

	protected function render() {
		if ( ! function_exists( 'wc_get_products' ) || ! taxonomy_exists( 'product_cat' ) ) {
			return;
		}

		$s      = $this->get_settings_for_display();
		$source = isset( $s['source'] ) ? (string) $s['source'] : 'top_level';
		$limit  = isset( $s['limit'] ) ? max( 1, min( 48, (int) $s['limit'] ) ) : 8;
		$title  = isset( $s['title'] ) ? trim( (string) $s['title'] ) : '';

		$args = array(
			'taxonomy'   => 'product_cat',
			'hide_empty' => true,
			'number'     => $limit,
		);

		if ( 'ids' === $source ) {
			$ids = array_values( array_filter( array_map( 'absint', explode( ',', (string) ( $s['ids'] ?? '' ) ) ) ) );
			if ( empty( $ids ) ) {
				return;
			}
			$args['include'] = $ids;
			$args['orderby'] = 'include';   // verilen sırayı koru
			unset( $args['number'] );        // seçilen TÜM ID'ler çıksın — limit kırpmasın
			$args['hide_empty'] = false;     // elle seçilen boş kategori de görünsün (açık seçim ezilmesin)
		} else {
			if ( 'top_level' === $source ) {
				$args['parent'] = 0;
			}
			$orderby = ( isset( $s['orderby'] ) && 'name' === $s['orderby'] ) ? 'name' : 'count';
			$args['orderby'] = $orderby;
			$args['order']   = ( 'name' === $orderby ) ? 'ASC' : 'DESC';
		}

		$terms = get_terms( $args );
		if ( is_wp_error( $terms ) || empty( $terms ) ) {
			return;
		}

		$show_count = ( isset( $s['show_count'] ) && 'yes' === $s['show_count'] );
		?>
		<section class="vst-cats-wrap">
			<?php if ( '' !== $title ) : ?>
				<h2 class="vst-carousel-title" style="margin:0 0 20px;"><?php echo esc_html( $title ); ?></h2>
			<?php endif; ?>
			<div class="vst-cats">
				<?php
				foreach ( $terms as $term ) {
					if ( ! $term instanceof WP_Term ) {
						continue;
					}
					$link = get_term_link( $term );
					if ( is_wp_error( $link ) ) {
						continue;
					}
					$thumb_id = (int) get_term_meta( $term->term_id, 'thumbnail_id', true );
					if ( $thumb_id ) {
						$img = wp_get_attachment_image( $thumb_id, 'woocommerce_thumbnail', false, array( 'alt' => $term->name, 'loading' => 'lazy' ) );
					} else {
						$ph  = function_exists( 'wc_placeholder_img' ) ? wc_placeholder_img( 'woocommerce_thumbnail' ) : '';
						$img = $ph;
					}
					?>
					<a class="vst-cat-card" href="<?php echo esc_url( $link ); ?>">
						<?php echo $img; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP core görsel HTML'i. ?>
						<span class="vst-cat-name"><?php echo esc_html( $term->name ); ?></span>
						<?php if ( $show_count ) : ?>
							<span class="vst-cat-count"><?php echo esc_html( sprintf( _n( '%s ürün', '%s ürün', (int) $term->count, 'velocity-storefront' ), number_format_i18n( (int) $term->count ) ) ); ?></span>
						<?php endif; ?>
					</a>
					<?php
				}
				?>
			</div>
		</section>
		<?php
	}
}
