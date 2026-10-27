<?php
/**
 * Ürün VİTRİNİ render motoru — hem `[velocity_carousel]` shortcode'u hem de
 * native Elementor "Ürün Vitrini" widget'ı (VST_Widget_Products) bunu kullanır.
 *
 * Seçili ürünleri tema ürün kartı şablonuyla (`content-product`) gösterir:
 *   - layout="carousel" : yatay kayan şerit (masaüstü 6, tablet 3, mobil 2 — CSS scroll-snap) + ok butonları
 *   - layout="grid"     : sabit ızgara (ok yok)
 *
 * Shortcode parametreleri (Elementor widget'ı aynı değerleri showcase()'e geçer):
 *   - title   : vitrin başlığı (boşsa başlık basılmaz)
 *   - source  : best_selling | recent | featured | sale | top_rated | category | ids
 *   - category: source="category" iken virgüllü ürün kategorisi slug listesi
 *   - ids     : source="ids" iken virgüllü ürün id listesi (ör. 12,44,90)
 *   - limit   : ürün sayısı (varsayılan 12, 1–48)
 *   - columns : masaüstü sütun sayısı (varsayılan 6, 1–8)
 *   - layout  : carousel | grid
 *
 * Varlıklar (CSS/JS) tema kartı stilinden bağımsız yalnız yerleşimi ele alır. WooCommerce
 * yoksa fatal vermez; boş döner.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Doğrudan erişim yok.
}

/**
 * Class VST_Carousel
 */
class VST_Carousel {

	const SHORTCODE = 'velocity_carousel';
	const HANDLE    = 'vst-carousel';

	public function hooks() {
		add_shortcode( self::SHORTCODE, array( $this, 'render' ) );
		// Handle'lar HER ZAMAN kayıtlı olsun: Elementor widget'ı get_style_depends() ile
		// bu handle'ları ister; kayıtlı değilse enqueue edemez.
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'register_assets' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue' ) );
	}

	/* ------------------------------------------------------------------ Varlıklar */

	/** Stil/script handle'larını kaydet (idempotent; statik → widget & manager da çağırabilir). */
	public static function register_assets() {
		if ( ! wp_style_is( self::HANDLE, 'registered' ) ) {
			wp_register_style( self::HANDLE, VST_URL . 'assets/carousel.css', array(), VST_VERSION );
		}
		if ( ! wp_script_is( self::HANDLE, 'registered' ) ) {
			// Vanilla JS — jQuery bağımlılığı yok.
			wp_register_script( self::HANDLE, VST_URL . 'assets/carousel.js', array(), VST_VERSION, true );
		}
	}

	/** Kayıt + enqueue (render anında çağrılır). */
	public static function ensure_assets() {
		self::register_assets();
		wp_enqueue_style( self::HANDLE );
		wp_enqueue_script( self::HANDLE );
	}

	/** Shortcode sayfa gövdesinde varsa CSS/JS'i head'de yükle (FOUC olmasın). */
	public function maybe_enqueue() {
		if ( ! is_singular() ) {
			return;
		}
		$post = get_post();
		if ( $post instanceof WP_Post && has_shortcode( (string) $post->post_content, self::SHORTCODE ) ) {
			self::ensure_assets();
		}
	}

	/* ------------------------------------------------------------------ Sorgu */

	/**
	 * Kaynağa göre wc_get_products argümanları.
	 *
	 * @param string $source best_selling|recent|featured|sale|ids
	 * @param int[]  $ids    source="ids" için ürün id'leri
	 * @param int    $limit  ürün sayısı
	 * @return array<string,mixed>
	 */
	private static function query_args( $source, $ids, $limit, $cats = array() ) {
		$args = array(
			'limit'      => $limit,
			'status'     => 'publish',
			'visibility' => 'catalog',
		);

		switch ( $source ) {
			case 'recent':
				$args['orderby'] = 'date';
				$args['order']   = 'DESC';
				break;

			case 'featured':
				$args['featured'] = true;
				$args['orderby']  = 'date';
				$args['order']    = 'DESC';
				break;

			case 'sale':
				$sale = function_exists( 'wc_get_product_ids_on_sale' ) ? wc_get_product_ids_on_sale() : array();
				// Boşsa "filtre yok → her şey" hatasına düşmemek için imkânsız id ver.
				$args['include'] = ! empty( $sale ) ? $sale : array( 0 );
				break;

			case 'top_rated':
				$args['orderby']  = 'meta_value_num';
				$args['meta_key'] = '_wc_average_rating'; // phpcs:ignore WordPress.DB.SlowDBQuery
				$args['order']    = 'DESC';
				break;

			case 'category':
				// Kategori boşsa "filtre yok → her şey" yerine çok satanlara düş (vitrin boş kalmasın).
				if ( ! empty( $cats ) ) {
					$args['category'] = $cats;
				}
				$args['orderby'] = 'popularity';
				$args['order']   = 'DESC';
				break;

			case 'ids':
				$args['include'] = ! empty( $ids ) ? $ids : array( 0 );
				$args['orderby'] = 'include'; // verilen sırayı koru
				break;

			case 'best_selling':
			default:
				$args['orderby'] = 'popularity'; // total_sales (footer col_products ile aynı yöntem)
				$args['order']   = 'DESC';
				break;
		}

		return $args;
	}

	/* ------------------------------------------------------------------ Render (paylaşılan) */

	/**
	 * Vitrin HTML'i — shortcode VE Elementor widget'ının ortak render'ı.
	 *
	 * @param array<string,mixed> $a title|source|ids(array)|limit|columns|layout
	 * @return string
	 */
	public static function showcase( array $a ) {
		// WooCommerce yoksa sessizce boş dön (fatal verme).
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_products' ) ) {
			return '';
		}

		$a = array_merge(
			array(
				'title'   => '',
				'source'  => 'best_selling',
				'ids'      => array(),
				'category' => '',
				'limit'    => 12,
				'columns'  => 6,
				'layout'   => 'carousel',
			),
			$a
		);

		$allowed = array( 'best_selling', 'recent', 'featured', 'sale', 'top_rated', 'category', 'ids' );
		$source  = in_array( $a['source'], $allowed, true ) ? $a['source'] : 'best_selling';
		$limit   = max( 1, min( 48, (int) $a['limit'] ) );
		$columns = max( 1, min( 8, (int) $a['columns'] ) );
		$is_grid = ( 'grid' === $a['layout'] );
		$ids     = is_array( $a['ids'] )
			? array_values( array_filter( array_map( 'absint', $a['ids'] ) ) )
			: array_values( array_filter( array_map( 'absint', explode( ',', (string) $a['ids'] ) ) ) );
		$title   = trim( (string) $a['title'] );

		$cats     = array_values( array_filter( array_map( 'sanitize_title', explode( ',', (string) $a['category'] ) ) ) );
		$products = wc_get_products( self::query_args( $source, $ids, $limit, $cats ) );
		if ( empty( $products ) ) {
			return '';
		}

		self::ensure_assets();

		// Bazı temalar loop kolon sayısını okur (kart iç boşluk/oranı için).
		if ( function_exists( 'wc_set_loop_prop' ) ) {
			wc_set_loop_prop( 'columns', $columns );
			wc_set_loop_prop( 'is_paginated', false );
		}

		// Global $post VE $product'ı koru; loop bittikten sonra geri yükle. ($product'ı da geri
		// yüklemezsek vitrinin SON ürününe takılı kalır; showcase ürün açıklamasına konursa
		// woocommerce_output_related_products/upsell $GLOBALS['product']'ı okuyup yanlış ürüne göre hesaplar.
		// wp_reset_postdata() global $product'a DOKUNMAZ.)
		$orig_post    = isset( $GLOBALS['post'] ) ? $GLOBALS['post'] : null;
		$orig_product = isset( $GLOBALS['product'] ) ? $GLOBALS['product'] : null;

		$track_class = 'products vst-carousel-track' . ( $is_grid ? ' is-grid' : '' );
		$show_head   = ( '' !== $title ); // head artık YALNIZ başlık; oklar body'de (kartların yanında)

		ob_start();
		?>
		<section class="vst-carousel<?php echo $is_grid ? ' vst-carousel--grid' : ''; ?>" style="--vst-cols-desktop:<?php echo esc_attr( (string) $columns ); ?>">
			<?php if ( $show_head ) : ?>
			<div class="vst-carousel-head">
				<h2 class="vst-carousel-title"><?php echo esc_html( $title ); ?></h2>
			</div>
			<?php endif; ?>
			<?php if ( ! $is_grid ) : ?>
			<div class="vst-carousel-body">
				<button type="button" class="vst-carousel-btn" data-dir="prev" aria-label="<?php esc_attr_e( 'Önceki', 'velocity-storefront' ); ?>">
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
				</button>
			<?php endif; ?>
			<ul class="<?php echo esc_attr( $track_class ); ?>">
				<?php
				foreach ( $products as $product ) {
					if ( ! $product instanceof WC_Product ) {
						continue;
					}
					$post_object = get_post( $product->get_id() );
					if ( ! $post_object ) {
						continue;
					}
					// content-product.php global $post + $product okur (permalink, başlık, fiyat, sepet).
					$GLOBALS['post']    = $post_object; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
					$GLOBALS['product'] = $product;
					setup_postdata( $post_object );
					wc_get_template_part( 'content', 'product' );
				}
				?>
			</ul>
			<?php if ( ! $is_grid ) : ?>
				<button type="button" class="vst-carousel-btn" data-dir="next" aria-label="<?php esc_attr_e( 'Sonraki', 'velocity-storefront' ); ?>">
					<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
				</button>
			</div>
			<?php endif; ?>
		</section>
		<?php

		// Global durumu geri yükle (sayfanın kalanını bozmamak için).
		$GLOBALS['post']    = $orig_post; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		$GLOBALS['product'] = $orig_product; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		wp_reset_postdata();
		if ( function_exists( 'wc_reset_loop' ) ) {
			wc_reset_loop();
		}

		return ob_get_clean();
	}

	/* ------------------------------------------------------------------ Shortcode */

	/**
	 * `[velocity_carousel ...]` çıktısı — atts'i normalize edip showcase()'e devreder.
	 *
	 * @param array|string $atts Shortcode nitelikleri.
	 * @return string
	 */
	public function render( $atts = array() ) {
		$atts = shortcode_atts(
			array(
				'title'   => '',
				'source'   => 'best_selling',
				'ids'      => '',
				'category' => '',
				'limit'    => 12,
				'columns'  => 6,
				'layout'   => 'carousel',
			),
			$atts,
			self::SHORTCODE
		);

		return self::showcase(
			array(
				'title'   => (string) $atts['title'],
				'source'  => (string) $atts['source'],
				'ids'      => (string) $atts['ids'],
				'category' => (string) $atts['category'],
				'limit'    => (int) $atts['limit'],
				'columns' => (int) $atts['columns'],
				'layout'  => (string) $atts['layout'],
			)
		);
	}
}
