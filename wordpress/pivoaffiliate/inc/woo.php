<?php
/**
 * WooCommerce: satışsız yapı. Ürünler satın alınmaz (harici ürün); sepet/ödeme/hesap sayfaları ana sayfaya yönlenir.
 * Arama ürünleri VE blog yazılarını birlikte arar. Woo'nun Product JSON-LD'si kapalıdır (tema kendi Article+Product
 * işaretlemesini fiyatsız basar — inc/seo.php). Liste/kart düğmeleri ortaklık bağlantısı olarak (sponsored) çizilir.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

// Harici ürün zaten satın alınamaz; elle eklenmiş basit ürünler de sepete girmesin.
add_filter( 'woocommerce_is_purchasable', '__return_false', 99 );

// Fiyat hiçbir yerde gösterilmez (güvenli mod; tema şablonları basmaz, eklenti/parçacıklar da basmasın).
add_filter(
	'woocommerce_get_price_html',
	static function ( $html, $product ) {
		return pa_is_affiliate( $product ) ? '' : $html;
	},
	99,
	2
);

// Woo Product şeması fiyat/puan içerebilir → boş (tema fiyatsız işaretleme basar).
add_filter( 'woocommerce_structured_data_product', '__return_empty_array', 100 );

add_action(
	'template_redirect',
	static function () {
		if ( ! function_exists( 'is_cart' ) || current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		if ( is_cart() || is_checkout() || ( is_account_page() && ! is_user_logged_in() ) ) {
			wp_safe_redirect( home_url( '/' ), 302 );
			exit;
		}
	}
);

// Listeler en yeniden eskiye (fiyat sıralaması bu sitede anlamsız); sayfa başına 12.
add_filter( 'woocommerce_default_catalog_orderby', static fn() => 'date' );
add_filter( 'loop_shop_per_page', static fn() => max( 6, min( 60, (int) pa_opt( 'archive.per_page', 12 ) ) ), 20 );

/**
 * Arama: ürün + yazı birlikte (post_type belirtilmemişse). Woo ürün aramasından (post_type=product) gelen istek Woo'nun
 * arşivine düşer — orada da aynı kart düzeni kullanılır. Aramadan gizlenmiş ürünler dışarıda kalır.
 */
add_action(
	'pre_get_posts',
	static function ( WP_Query $q ) {
		if ( is_admin() || ! $q->is_main_query() || ! $q->is_search() || $q->get( 'post_type' ) ) {
			return;
		}
		$q->set( 'post_type', array( 'product', 'post' ) );
		$q->set( 'posts_per_page', 12 );
		if ( taxonomy_exists( 'product_visibility' ) ) {
			$tax   = (array) $q->get( 'tax_query' );
			$tax[] = array(
				'taxonomy' => 'product_visibility',
				'field'    => 'name',
				'terms'    => array( 'exclude-from-search' ),
				'operator' => 'NOT IN',
			);
			$q->set( 'tax_query', $tax );
		}
	}
);

// Başka eklentilerin bastığı Woo liste düğmeleri de ortaklık bağlantısı olsun (rel/target/metin, tıklama sayacı).
add_filter(
	'woocommerce_loop_add_to_cart_link',
	static function ( $html, $product ) {
		if ( ! pa_is_affiliate( $product ) ) {
			return $html;
		}
		$d = pa_product_data( $product->get_id() );
		return '' === $d['url'] ? '' : pa_buy_link( $d, 'pa_card_buy', 'pa-btn pa-btn--sm pa-btn--buy' );
	},
	20,
	2
);

add_filter(
	'woocommerce_product_single_add_to_cart_text',
	static function ( $text, $product ) {
		if ( ! pa_is_affiliate( $product ) ) {
			return $text;
		}
		$d = pa_product_data( $product->get_id() );
		return pa_tp( 'pa_buy', $d['platform'] );
	},
	20,
	2
);

// Woo arşivinin varsayılan sayaç/sıralama/kenar çubuğu çıktıları tema şablonunda kullanılmıyor; başka şablona sızmasın.
add_action(
	'wp',
	static function () {
		remove_action( 'woocommerce_sidebar', 'woocommerce_get_sidebar', 10 );
	}
);
