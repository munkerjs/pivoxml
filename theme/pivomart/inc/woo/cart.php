<?php
/**
 * Sepet: sayfa yenilenmeden ürün formu gönderimi, çekmece adet/sil uçları, öneriler, sepet ve ödeme sayfası
 * pazarlama kancaları (ücretsiz kargo çubuğu, tamamlayıcı ürünler, güven kutuları, adım göstergesi).
 *
 * @package Pivomart
 */

use Pivomart\Facts;

defined( 'ABSPATH' ) || exit;

function pm_is_wc_ajax( string $endpoint ): bool {
	return isset( $_GET['wc-ajax'] ) && $endpoint === $_GET['wc-ajax']; // phpcs:ignore WordPress.Security.NonceVerification
}

// Ürün formu AJAX ile gönderildiğinde Woo'nun form işleyicisi (wp_loaded) yönlendirme yapmasın; yanıtı biz döneriz.
add_filter(
	'woocommerce_add_to_cart_redirect',
	static fn( $url ) => pm_is_wc_ajax( 'pm_add_to_cart' ) ? false : $url,
	100
);

/**
 * wc-ajax=pm_add_to_cart: ürün formu FormData ile gönderilir. Ürünü WooCommerce'in kendi form işleyicisi ekler
 * (doğrulamalar, PivoXML min adet/paket, ürün ek alanları, woocommerce_add_to_cart kancaları aynen çalışır).
 */
add_action(
	'wc_ajax_pm_add_to_cart',
	static function () {
		nocache_headers();
		$errors = array();
		foreach ( wc_get_notices( 'error' ) as $n ) {
			$errors[] = wp_strip_all_tags( is_array( $n ) ? $n['notice'] : $n );
		}
		$ok = ! $errors && did_action( 'woocommerce_add_to_cart' ) > 0;
		wc_clear_notices();
		wp_send_json(
			array(
				'ok'       => $ok,
				'errors'   => $errors,
				'cart'     => pm_mini_cart_data(),
				'checkout' => ! empty( $_POST['pm_buy_now'] ) ? wc_get_checkout_url() : '', // phpcs:ignore WordPress.Security.NonceVerification
			)
		);
	}
);

/** Çekmece adet/sil: yalnız POST + aynı kaynak; WooCommerce sepet API'si. */
$pm_cart_mutation = static function ( string $mode ) {
	nocache_headers();
	if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) || ! pm_same_origin() ) { // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		wp_send_json_error( array( 'message' => 'Geçersiz istek.' ), 403 );
	}
	$key = isset( $_POST['key'] ) ? sanitize_text_field( wp_unslash( $_POST['key'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$ci  = WC()->cart->get_cart_item( $key );
	if ( ! $ci ) {
		wp_send_json( pm_mini_cart_data() );
	}
	if ( 'remove' === $mode ) {
		WC()->cart->remove_cart_item( $key );
	} else {
		$qty = max( 0, (int) ( $_POST['qty'] ?? 1 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		$p   = $ci['data'];
		$max = $p->get_max_purchase_quantity();
		if ( $max > 0 ) {
			$qty = min( $qty, $max );
		}
		// PivoXML min adet / adım ve diğer eklentiler bu filtreyle doğrular.
		$valid = apply_filters( 'woocommerce_update_cart_validation', true, $key, $ci, $qty );
		if ( $valid ) {
			WC()->cart->set_quantity( $key, $qty, true );
		}
	}
	WC()->cart->calculate_totals();
	$errors = array();
	foreach ( wc_get_notices( 'error' ) as $n ) {
		$errors[] = wp_strip_all_tags( is_array( $n ) ? $n['notice'] : $n );
	}
	wc_clear_notices();
	wp_send_json( array_merge( pm_mini_cart_data(), array( 'errors' => $errors ) ) );
};
add_action( 'wc_ajax_pm_cart_qty', static fn() => $pm_cart_mutation( 'qty' ) );
add_action( 'wc_ajax_pm_cart_remove', static fn() => $pm_cart_mutation( 'remove' ) );

/**
 * Sepet önerileri (çekmece + sepet sayfası). Ücretsiz kargoya kalan tutar varsa onu tamamlayacak, stokta,
 * sepetteki kategorilerden ürünler; yoksa son eklenen ürünün çapraz satışları → alternatifleri.
 *
 * @return int[]
 */
function pm_cart_suggest_ids( int $limit = 4 ): array {
	$cart = WC()->cart;
	if ( ! $cart || $cart->is_empty() ) {
		return array();
	}
	$in_cart = array();
	$cats    = array();
	$last    = null;
	foreach ( $cart->get_cart() as $ci ) {
		$pid       = (int) $ci['product_id'];
		$in_cart[] = $pid;
		$last      = $ci['data'];
		foreach ( wc_get_product_term_ids( $pid, 'product_cat' ) as $c ) {
			$cats[ $c ] = true;
		}
	}
	$prog = Facts::cart_progress();
	$ids  = array();
	if ( $prog && 'progress' === $prog['state'] && $cats ) {
		$rem = (float) $prog['remaining'];
		global $wpdb;
		$cat_ids = implode( ',', array_map( 'intval', array_slice( array_keys( $cats ), 0, 30 ) ) );
		$ids     = array_map(
			'intval',
			(array) $wpdb->get_col( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare(
					"SELECT l.product_id FROM {$wpdb->wc_product_meta_lookup} l
					JOIN {$wpdb->term_relationships} tr ON tr.object_id = l.product_id
					JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id AND tt.taxonomy = 'product_cat' AND tt.term_id IN ({$cat_ids})
					JOIN {$wpdb->posts} p ON p.ID = l.product_id AND p.post_status = 'publish' AND p.post_type = 'product'
					WHERE l.stock_status = 'instock' AND l.min_price BETWEEN %f AND %f
					GROUP BY l.product_id ORDER BY l.total_sales DESC, l.min_price ASC LIMIT %d", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $cat_ids tamsayı listesi.
					$rem / 1.18,
					$rem * 2.2,
					$limit + count( $in_cart )
				)
			)
		);
	}
	if ( count( $ids ) < $limit && $last instanceof WC_Product ) {
		$parent = $last->get_parent_id() ? wc_get_product( $last->get_parent_id() ) : $last;
		$ids    = array_merge( $ids, array_map( 'intval', $parent->get_cross_sell_ids() ), pm_alternative_ids( $parent ) );
	}
	$ids = array_values( array_diff( array_unique( $ids ), $in_cart ) );
	$out = array();
	foreach ( $ids as $id ) {
		$p = wc_get_product( $id );
		if ( $p && $p->is_visible() && $p->is_purchasable() && $p->is_in_stock() ) {
			$out[] = $id;
			if ( count( $out ) >= $limit ) {
				break;
			}
		}
	}
	return $out;
}

/** Çekmece için öneri verisi (istemcide textContent ile basılır). */
add_filter(
	'pm_mini_cart_data',
	static function ( array $data ) {
		$data['suggest'] = array();
		foreach ( pm_cart_suggest_ids( 4 ) as $id ) {
			$p   = wc_get_product( $id );
			$img = wp_get_attachment_image_src( (int) $p->get_image_id(), 'woocommerce_gallery_thumbnail' );
			$data['suggest'][] = array(
				'id'    => $id,
				'name'  => wp_strip_all_tags( $p->get_name() ),
				'price' => Facts::money( pm_display_price( $p ) ),
				'url'   => $p->get_permalink(),
				'img'   => $img ? $img[0] : '',
				'ajax'  => $p->is_type( 'simple' ),
			);
		}
		return $data;
	}
);

/* ───────────── Sepet ve ödeme sayfaları ───────────── */

function pm_steps( int $active ): void {
	$steps = array( 1 => 'Sepetim', 2 => 'Ödeme', 3 => 'Sipariş tamamlandı' );
	echo '<ol class="pm-steps">';
	foreach ( $steps as $i => $label ) {
		echo '<li class="' . ( $i < $active ? 'is-done' : ( $i === $active ? 'is-current' : '' ) ) . '"' . ( $i === $active ? ' aria-current="step"' : '' ) . '><span>' . (int) $i . '</span>' . esc_html( $label ) . '</li>';
	}
	echo '</ol>';
}

function pm_free_ship_bar(): void {
	$p = Facts::cart_progress();
	if ( ! $p ) {
		return;
	}
	$txt = 'free' === $p['state'] ? 'Tebrikler, kargonuz bedava!' : sprintf( 'Ücretsiz kargo için %s daha ekleyin', Facts::money( (float) $p['remaining'] ) );
	echo '<div class="pm-fsbar' . ( 'free' === $p['state'] ? ' is-free' : '' ) . '" role="status">' . pm_icon( 'truck' ) . '<div class="pm-fsbar__in"><span>' . esc_html( $txt ) . '</span><span class="pm-fsbar__bar"><i style="width:' . (int) $p['percent'] . '%"></i></span></div></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

add_action( 'woocommerce_before_cart', static fn() => pm_steps( 1 ), 5 );
add_action( 'woocommerce_before_checkout_form', static fn() => pm_steps( 2 ), 1 );
add_action( 'woocommerce_before_thankyou', static fn() => pm_steps( 3 ), 1 );
add_action( 'woocommerce_before_cart_table', 'pm_free_ship_bar', 5 );
add_action( 'woocommerce_review_order_before_payment', 'pm_free_ship_bar', 5 );

// Sepet sayfası: "Ücretsiz kargo için şunları da ekleyebilirsin" / "Bunları da beğenebilirsin".
add_action(
	'woocommerce_after_cart',
	static function () {
		$ids = pm_cart_suggest_ids( 6 );
		if ( ! $ids ) {
			return;
		}
		$p    = Facts::cart_progress();
		$head = $p && 'progress' === $p['state'] ? sprintf( 'Ücretsiz kargo için %s kaldı — bunları da ekleyebilirsin', Facts::money( (float) $p['remaining'] ) ) : 'Bunları da beğenebilirsin';
		pm_loop_begin( 'cart_suggest' );
		echo '<section class="pm-pd__sec pm-cart-suggest"><div class="pm-sec-head"><h2 class="pm-sec-head__t">' . esc_html( $head ) . '</h2></div><ul class="products columns-6">';
		foreach ( $ids as $id ) {
			echo \Pivomart\Render::structural( 'product-card', array( 'product' => wc_get_product( $id ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</ul></section>';
	},
	20
);

// Ödeme: güven kutuları + teslimat/iade özeti (sürprizsiz, Merchant uyumu).
add_action(
	'woocommerce_review_order_after_payment',
	static function () {
		echo '<div class="pm-checkout-trust">';
		pm_part_trust();
		echo '</div>';
	}
);

// Woo stilleri sepet/ödeme/hesapta da kaldırılır; görünüm cart-pages bileşeninden (CSS) gelir.
add_filter( 'woocommerce_enqueue_styles', '__return_empty_array', 20 );
add_filter(
	'pm_request_components',
	static function ( array $ids ) {
		if ( is_cart() || is_checkout() || is_account_page() ) {
			$ids[] = 'cart-pages';
			$ids[] = 'product-card';
		}
		return $ids;
	}
);
