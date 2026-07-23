<?php
/**
 * HTML Blokları — yeniden kullanılabilir içerik blokları (WoodMart "HTML Block" muadili).
 *
 * `vst_block` özel gönderi tipi: Elementor (ya da klasik editör) ile bir kez tasarla → her yere göm.
 * Gömme yolları: `[velocity_block id="12"]` shortcode'u VEYA "HTML Bloğu" Elementor widget'ı.
 * Render: Elementor ile yapıldıysa Elementor frontend içeriği, değilse the_content.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Blocks
 */
class VST_Blocks {

	const CPT = 'vst_block';

	public function hooks() {
		add_action( 'init', array( $this, 'register_cpt' ) );
		add_action( 'init', array( $this, 'enable_elementor_support' ), 20 );
		add_shortcode( 'velocity_block', array( $this, 'shortcode' ) );
	}

	/** `vst_block` CPT — herkese açık değil (tek başına URL'i yok), yalnız gömülür. */
	public function register_cpt() {
		register_post_type(
			self::CPT,
			array(
				'labels'              => array(
					'name'          => __( 'HTML Blokları', 'velocity-storefront' ),
					'singular_name' => __( 'HTML Bloğu', 'velocity-storefront' ),
					'add_new'       => __( 'Yeni Ekle', 'velocity-storefront' ),
					'add_new_item'  => __( 'Yeni HTML Bloğu', 'velocity-storefront' ),
					'edit_item'     => __( 'Bloğu Düzenle', 'velocity-storefront' ),
					'new_item'      => __( 'Yeni Blok', 'velocity-storefront' ),
					'search_items'  => __( 'Blok Ara', 'velocity-storefront' ),
					'not_found'     => __( 'Blok bulunamadı', 'velocity-storefront' ),
					'menu_name'     => __( 'HTML Blokları', 'velocity-storefront' ),
				),
				'public'              => false,
				'show_ui'             => true,
				'show_in_menu'        => true,
				'show_in_rest'        => true, // Gutenberg + Elementor + REST düzenleme
				'menu_icon'           => 'dashicons-layout',
				'menu_position'       => 58,
				'supports'            => array( 'title', 'editor', 'revisions' ),
				'has_archive'         => false,
				'rewrite'             => false,
				'exclude_from_search' => true,
				'publicly_queryable'  => false,
				'capability_type'     => 'post',
			)
		);
	}

	/**
	 * CPT'yi Elementor'un düzenleyebileceği tipler listesine ekle (yoksa "Elementor ile Düzenle"
	 * butonu çıkmaz). Elementor bu listeyi `elementor_cpt_support` option'ından okur; varsayılan
	 * ['post','page']. Additive + idempotent — mevcut tipleri korur.
	 */
	public function enable_elementor_support() {
		if ( ! did_action( 'elementor/loaded' ) ) {
			return;
		}
		$supported = get_option( 'elementor_cpt_support' );
		if ( ! is_array( $supported ) ) {
			$supported = array( 'post', 'page' );
		}
		if ( ! in_array( self::CPT, $supported, true ) ) {
			$supported[] = self::CPT;
			update_option( 'elementor_cpt_support', $supported );
		}
	}

	/** `[velocity_block id="12"]` → blok içeriği. */
	public function shortcode( $atts ) {
		$atts = shortcode_atts( array( 'id' => 0 ), $atts, 'velocity_block' );
		return self::render_block( (int) $atts['id'] );
	}

	/**
	 * Bir bloğun render'ı — Elementor ile yapıldıysa Elementor frontend içeriği, değilse the_content.
	 *
	 * @param int $id vst_block gönderi id'si.
	 * @return string
	 */
	public static function render_block( $id ) {
		$id = (int) $id;
		if ( ! $id ) {
			return '';
		}
		$post = get_post( $id );
		if ( ! $post || self::CPT !== $post->post_type || 'publish' !== $post->post_status ) {
			return '';
		}

		// Sonsuz döngü koruması: bir blok kendini (ya da render zincirinde tekrar) gömerse durdur.
		static $rendering = array();
		if ( isset( $rendering[ $id ] ) ) {
			return '';
		}
		$rendering[ $id ] = true;

		$html = '';
		if (
			class_exists( '\Elementor\Plugin' )
			&& isset( \Elementor\Plugin::$instance->documents )
			&& \Elementor\Plugin::$instance->documents->get( $id )
			&& \Elementor\Plugin::$instance->documents->get( $id )->is_built_with_elementor()
		) {
			$html = \Elementor\Plugin::$instance->frontend->get_builder_content_for_display( $id );
		} else {
			$html = apply_filters( 'the_content', $post->post_content );
		}

		unset( $rendering[ $id ] );
		return $html;
	}

	/**
	 * Yayınlanmış blokların id→başlık listesi (Elementor widget select'i için).
	 *
	 * @return array<int,string>
	 */
	public static function options() {
		$out   = array();
		$posts = get_posts(
			array(
				'post_type'      => self::CPT,
				'post_status'    => 'publish',
				'posts_per_page' => 200,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);
		foreach ( $posts as $p ) {
			$out[ $p->ID ] = $p->post_title ? $p->post_title : ( '#' . $p->ID );
		}
		return $out;
	}
}
