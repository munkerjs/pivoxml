<?php
/**
 * `[velocity_carousel]` — başlıklı ürün VİTRİNİ (yatay kayan carousel/slider).
 *
 * Seçili ürünleri tema ürün kartı şablonuyla (`content-product`) yatay, dokunmatik
 * kaydırılabilir bir şeritte gösterir: masaüstü 6, tablet 3, mobil 2 ürün yan yana
 * (CSS `scroll-snap`). Ok butonları şeridi bir "sayfa" kaydırır.
 *
 * Parametreler:
 *   - title   : vitrin başlığı (boşsa başlık basılmaz)
 *   - source  : best_selling | recent | featured | sale | ids
 *   - ids     : source="ids" iken virgüllü ürün id listesi (ör. 12,44,90)
 *   - limit   : ürün sayısı (varsayılan 12, 1–48)
 *   - columns : masaüstü sütun sayısı (varsayılan 6, 1–8)
 *
 * Varlıklar (CSS/JS) yalnız shortcode sayfada varsa yüklenir. WooCommerce yoksa
 * fatal vermez; boş döner.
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
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue' ) );
	}

	/* ------------------------------------------------------------------ Varlıklar */

	/** Shortcode sayfa gövdesinde varsa CSS/JS'i head'de yükle (FOUC olmasın). */
	public function maybe_enqueue() {
		$this->register_assets();

		if ( ! is_singular() ) {
			return;
		}
		$post = get_post();
		if ( $post instanceof WP_Post && has_shortcode( (string) $post->post_content, self::SHORTCODE ) ) {
			$this->enqueue_assets();
		}
	}

	private function register_assets() {
		if ( ! wp_style_is( self::HANDLE, 'registered' ) ) {
			wp_register_style( self::HANDLE, VST_URL . 'assets/carousel.css', array(), VST_VERSION );
		}
		if ( ! wp_script_is( self::HANDLE, 'registered' ) ) {
			// Vanilla JS — jQuery bağımlılığı yok.
			wp_register_script( self::HANDLE, VST_URL . 'assets/carousel.js', array(), VST_VERSION, true );
		}
	}

	/**
	 * Render sırasında da yükle: shortcode Elementor widget'ı / template part içindeyse
	 * has_shortcode( post_content ) onu göremez.
	 */
	private function enqueue_assets() {
		$this->register_assets();
		wp_enqueue_style( self::HANDLE );
		wp_enqueue_script( self::HANDLE );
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
	private function query_args( $source, $ids, $limit ) {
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

	/* ------------------------------------------------------------------ Render */

	/**
	 * `[velocity_carousel ...]` çıktısı.
	 *
	 * @param array|string $atts Shortcode nitelikleri.
	 * @return string
	 */
	public function render( $atts = array() ) {
		// WooCommerce yoksa sessizce boş dön (fatal verme).
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_products' ) ) {
			return '';
		}

		$atts = shortcode_atts(
			array(
				'title'   => '',
				'source'  => 'best_selling',
				'ids'     => '',
				'limit'   => 12,
				'columns' => 6,
			),
			$atts,
			self::SHORTCODE
		);

		$allowed = array( 'best_selling', 'recent', 'featured', 'sale', 'ids' );
		$source  = in_array( $atts['source'], $allowed, true ) ? $atts['source'] : 'best_selling';
		$limit   = max( 1, min( 48, (int) $atts['limit'] ) );
		$columns = max( 1, min( 8, (int) $atts['columns'] ) );
		$ids     = array_values( array_filter( array_map( 'absint', explode( ',', (string) $atts['ids'] ) ) ) );
		$title   = trim( (string) $atts['title'] );

		$products = wc_get_products( $this->query_args( $source, $ids, $limit ) );
		if ( empty( $products ) ) {
			return '';
		}

		$this->enqueue_assets();

		// Bazı temalar loop kolon sayısını okur (kart iç boşluk/oranı için).
		if ( function_exists( 'wc_set_loop_prop' ) ) {
			wc_set_loop_prop( 'columns', $columns );
			wc_set_loop_prop( 'is_paginated', false );
		}

		// Global $post VE $product'ı koru; loop bittikten sonra geri yükle. ($product'ı da geri
		// yüklemezsek carousel'in SON ürününe takılı kalır; shortcode ürün açıklamasına konursa
		// woocommerce_output_related_products/upsell $GLOBALS['product']'ı okuyup yanlış ürüne göre hesaplar.
		// wp_reset_postdata() global $product'a DOKUNMAZ.)
		$orig_post    = isset( $GLOBALS['post'] ) ? $GLOBALS['post'] : null;
		$orig_product = isset( $GLOBALS['product'] ) ? $GLOBALS['product'] : null;

		ob_start();
		?>
		<section class="vst-carousel" style="--vst-cols-desktop:<?php echo esc_attr( (string) $columns ); ?>">
			<div class="vst-carousel-head">
				<?php if ( '' !== $title ) : ?>
					<h2 class="vst-carousel-title"><?php echo esc_html( $title ); ?></h2>
				<?php endif; ?>
				<div class="vst-carousel-nav">
					<button type="button" class="vst-carousel-btn" data-dir="prev" aria-label="<?php esc_attr_e( 'Önceki', 'velocity-storefront' ); ?>">
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
					</button>
					<button type="button" class="vst-carousel-btn" data-dir="next" aria-label="<?php esc_attr_e( 'Sonraki', 'velocity-storefront' ); ?>">
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
					</button>
				</div>
			</div>
			<ul class="products vst-carousel-track">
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
}
