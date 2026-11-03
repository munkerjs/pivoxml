<?php
/**
 * Varlıklar: sayfa başına TEK CSS (assets/dist/pa.css + satır içi tasarım belirteçleri) ve TEK JS (assets/dist/pa.js, defer).
 * jQuery yok. WooCommerce'in ve çekirdeğin bu sitede gereksiz stilleri/betikleri (sepet, ödeme, blok stilleri) kaldırılır.
 * Kaynak assets/src → `node build.mjs` (esbuild, minify).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

// WooCommerce'in genel stilleri yok (tema kendi şablonlarını çizer).
add_filter( 'woocommerce_enqueue_styles', '__return_empty_array' );

add_action(
	'wp_enqueue_scripts',
	static function () {
		$css = PA_DIR . '/assets/dist/pa.css';
		$js  = PA_DIR . '/assets/dist/pa.js';
		wp_enqueue_style( 'pa', PA_URI . '/assets/dist/pa.css', array(), PA_VERSION . '-' . ( is_file( $css ) ? filemtime( $css ) : 0 ) );
		wp_add_inline_style( 'pa', pa_tokens_css( (array) pa_opt( 'tokens', array() ) ) );
		wp_enqueue_script( 'pa', PA_URI . '/assets/dist/pa.js', array(), PA_VERSION . '-' . ( is_file( $js ) ? filemtime( $js ) : 0 ), array( 'in_footer' => true, 'strategy' => 'defer' ) );
	}
);

// Satış olmayan sitede gereksiz WooCommerce/çekirdek varlıkları (sepet parçaları, sipariş kaynağı izleme, blok stilleri).
add_action(
	'wp_enqueue_scripts',
	static function () {
		foreach ( array( 'wc-cart-fragments', 'wc-add-to-cart', 'woocommerce', 'wc-single-product', 'sourcebuster-js', 'wc-order-attribution', 'wc-jquery-blockui', 'jquery-blockui', 'js-cookie', 'wc-js-cookie', 'wc-add-to-cart-variation', 'zoom', 'flexslider', 'photoswipe-ui-default', 'wc-zoom', 'wc-flexslider', 'wc-photoswipe-ui-default' ) as $h ) {
			wp_dequeue_script( $h );
		}
		foreach ( array( 'wc-blocks-style', 'woocommerce-general', 'woocommerce-layout', 'woocommerce-smallscreen', 'woocommerce-inline', 'classic-theme-styles', 'photoswipe', 'photoswipe-default-skin', 'wc-blocks-vendors-style' ) as $h ) {
			wp_dequeue_style( $h );
		}
		if ( ! pa_needs_block_styles() ) {
			wp_dequeue_style( 'wp-block-library' );
			wp_dequeue_style( 'global-styles' );
		}
	},
	100
);

/** Blok stilleri (blok kütüphanesi + global stiller) yalnız blok içeren tekil yazı/sayfada gerekir. */
function pa_needs_block_styles(): bool {
	$post = is_singular() ? get_queried_object() : null;
	return $post instanceof WP_Post && has_blocks( $post );
}

add_action(
	'wp',
	static function () {
		if ( ! is_admin() && ! pa_needs_block_styles() ) {
			remove_action( 'wp_enqueue_scripts', 'wp_enqueue_global_styles' );
			remove_action( 'wp_footer', 'wp_enqueue_global_styles', 1 );
		}
	}
);

// JS var mı? (menü/arama düğmeleri JS yoksa açık görünür) + Inter ön yüklemesi (LCP metni beklemesin).
add_action(
	'wp_head',
	static function () {
		echo "<script>document.documentElement.classList.add('js')</script>\n";
		if ( 'system' !== pa_opt( 'tokens.font', 'inter' ) ) {
			echo '<link rel="preload" href="' . esc_url( PA_URI . '/assets/fonts/inter-latin-wght-normal.woff2' ) . '" as="font" type="font/woff2" crossorigin>' . "\n";
		}
	},
	1
);
