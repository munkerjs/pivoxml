<?php
/**
 * Elementor widget'ı: "Blog Yazıları" (velocity-posts).
 *
 * Son blog yazılarını kart ızgarası olarak gösterir (ana sayfa "Blogdan" bölümü, kategori sayfası altı vb.):
 * öne çıkan görsel, kategori, tarih, başlık, özet, "Devamını oku". Kategori filtresi + sayı + sütun ayarlanır.
 * Sorgu hafiftir (no_found_rows, yapışkan yazılar yok sayılır); görsel yoksa kart görselsiz basılır.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Posts
 */
class VST_Widget_Posts extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-posts';
	}

	public function get_title() {
		return __( 'Blog Yazıları', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-posts-grid';
	}

	public function get_keywords() {
		return array( 'velocity', 'blog', 'yazı', 'post', 'haber', 'makale', 'news' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Blog Yazıları', 'velocity-storefront' ) ) );

		$this->add_control( 'title', array(
			'label'   => __( 'Başlık', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Blogdan', 'velocity-storefront' ),
		) );

		$cats = array( '' => __( 'Tümü', 'velocity-storefront' ) );
		foreach ( get_categories( array( 'hide_empty' => true, 'number' => 100 ) ) as $c ) {
			$cats[ (string) $c->term_id ] = $c->name;
		}
		$this->add_control( 'category', array(
			'label'   => __( 'Kategori', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => $cats,
			'default' => '',
		) );

		$this->add_control( 'count', array(
			'label'   => __( 'Yazı sayısı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::NUMBER,
			'min'     => 1,
			'max'     => 12,
			'default' => 3,
		) );

		$this->add_responsive_control( 'columns', array(
			'label'           => __( 'Sütun', 'velocity-storefront' ),
			'type'            => \Elementor\Controls_Manager::NUMBER,
			'min'             => 1,
			'max'             => 4,
			'desktop_default' => 3,
			'tablet_default'  => 2,
			'mobile_default'  => 1,
			'selectors'       => array( '{{WRAPPER}} .vst-posts' => '--vst-post-cols: {{VALUE}};' ),
		) );

		$sw = array(
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		);
		$this->add_control( 'show_image', array_merge( $sw, array( 'label' => __( 'Görsel', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_meta', array_merge( $sw, array( 'label' => __( 'Kategori + tarih', 'velocity-storefront' ) ) ) );
		$this->add_control( 'show_excerpt', array_merge( $sw, array( 'label' => __( 'Özet', 'velocity-storefront' ) ) ) );
		$this->add_control( 'excerpt_words', array(
			'label'     => __( 'Özet uzunluğu (kelime)', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::NUMBER,
			'min'       => 5,
			'max'       => 60,
			'default'   => 18,
			'condition' => array( 'show_excerpt' => 'yes' ),
		) );
		$this->add_control( 'more_text', array(
			'label'   => __( 'Bağlantı metni', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Devamını oku', 'velocity-storefront' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$count = max( 1, min( 12, (int) ( $s['count'] ?? 3 ) ) );
		$args  = array(
			'post_type'           => 'post',
			'post_status'         => 'publish',
			'posts_per_page'      => $count,
			'ignore_sticky_posts' => true,
			'no_found_rows'       => true,
			'has_password'        => false,
		);
		if ( ! empty( $s['category'] ) ) {
			$args['cat'] = (int) $s['category'];
		}
		$q = new WP_Query( $args );
		if ( ! $q->have_posts() ) {
			$this->vst_editor_note( __( 'Henüz yayınlanmış blog yazısı yok.', 'velocity-storefront' ) );
			return;
		}
		$on    = static function ( $k ) use ( $s ) {
			return 'yes' === ( $s[ $k ] ?? 'yes' );
		};
		$words = max( 5, min( 60, (int) ( $s['excerpt_words'] ?? 18 ) ) );
		$more  = trim( (string) ( $s['more_text'] ?? '' ) );

		echo '<section class="vst-posts-wrap">';
		if ( ! empty( $s['title'] ) ) {
			echo '<h2 class="vst-posts-title">' . esc_html( $s['title'] ) . '</h2>';
		}
		echo '<div class="vst-posts">';
		while ( $q->have_posts() ) {
			$q->the_post();
			$url = get_permalink();
			echo '<article class="vst-post">';
			if ( $on( 'show_image' ) && has_post_thumbnail() ) {
				echo '<a class="vst-post-img" href="' . esc_url( $url ) . '" tabindex="-1" aria-hidden="true">' . get_the_post_thumbnail( null, 'medium_large', array( 'loading' => 'lazy', 'alt' => '' ) ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			echo '<div class="vst-post-body">';
			if ( $on( 'show_meta' ) ) {
				$cat = get_the_category();
				echo '<div class="vst-post-meta">';
				if ( $cat ) {
					echo '<span class="vst-post-cat">' . esc_html( $cat[0]->name ) . '</span>';
				}
				echo '<time datetime="' . esc_attr( get_the_date( 'c' ) ) . '">' . esc_html( get_the_date() ) . '</time></div>';
			}
			echo '<h3 class="vst-post-h"><a href="' . esc_url( $url ) . '">' . esc_html( get_the_title() ) . '</a></h3>';
			if ( $on( 'show_excerpt' ) ) {
				echo '<p class="vst-post-ex">' . esc_html( wp_trim_words( wp_strip_all_tags( get_the_excerpt() ), $words, '…' ) ) . '</p>';
			}
			if ( '' !== $more ) {
				echo '<a class="vst-post-more" href="' . esc_url( $url ) . '">' . esc_html( $more ) . ' <span aria-hidden="true">→</span></a>';
			}
			echo '</div></article>';
		}
		echo '</div></section>';
		wp_reset_postdata();
	}
}
