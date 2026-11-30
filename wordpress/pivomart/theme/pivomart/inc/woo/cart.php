<?php
/**
 * Sepet: sayfa yenilenmeden ürün formu gönderimi, öneriler, sepet ve ödeme sayfası
 * pazarlama kancaları (ücretsiz kargo çubuğu, tamamlayıcı ürünler, güven kutuları, adım göstergesi).
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_is_wc_ajax( string $endpoint ): bool {
	return isset( $_GET['wc-ajax'] ) && $endpoint === $_GET['wc-ajax']; // phpcs:ignore WordPress.Security.NonceVerification
}

/**
 * Kaçışlı panel metni + metindeki {yer}lere HTML parçası (kalın yazı, bağlantı). $html değerleri çağıranca
 * kaçışlanmış/güvenli olmalı. Yönetici metni boşalttıysa ''.
 */
function pm_txt_html( string $key, array $html = array(), array $vars = array() ): string {
	$mark = array();
	foreach ( array_keys( $html ) as $k ) {
		$mark[ $k ] = "\x01" . $k . "\x02";
	}
	$t = esc_html( pm_txt( $key, $vars + $mark ) );
	foreach ( $html as $k => $h ) {
		$t = str_replace( "\x01" . $k . "\x02", (string) $h, $t );
	}
	return $t;
}

/** Mağaza bilgisiyle doldurulan panel metni: bilgi eksikse null (öğe gizlenir), yönetici boşalttıysa ''. Kaçışsız. */
function pm_txt_facts( string $key ): ?string {
	$own = Settings::get( 'texts.' . $key );
	$tpl = is_string( $own ) ? $own : (string) ( pm_texts()[ $key ]['d'] ?? '' );
	return '' === $tpl ? '' : Facts::text( $tpl );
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

/**
 * Sepet önerileri (çekmece + sepet sayfası). Ücretsiz kargoya kalan tutar varsa onu tamamlayacak, stokta,
 * sepetteki kategorilerden ürünler; yoksa son eklenen ürünün çapraz satışları → alternatifleri.
 *
 * @return int[]
 */
function pm_cart_suggest_ids( int $limit = 4 ): array {
	$cart = WC()->cart;
	if ( $limit < 1 || ! $cart || $cart->is_empty() ) {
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
	$ids = pm_images_first( array_values( array_diff( array_unique( $ids ), $in_cart ) ) );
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
	return \Pivomart\CartSuggest::merge( pm_cart_featured_ids( $in_cart, $prog ), $out, $in_cart, $limit );
}

/**
 * Mağaza sahibinin seçtiği öne çıkan ürünler (cart.featured): görünür + satın alınabilir + stokta + sepette değil.
 * Ücretsiz kargoya kalan tutarı tamamlayanlar öne (CartSuggest::order_featured).
 *
 * @return int[]
 */
function pm_cart_featured_ids( array $in_cart, ?array $prog ): array {
	$list = Settings::get( 'cart.featured', array() );
	if ( ! is_array( $list ) || ! $list ) {
		return array();
	}
	$prices = array();
	foreach ( array_slice( $list, 0, 24 ) as $id ) {
		$id = (int) $id;
		if ( $id <= 0 || in_array( $id, $in_cart, true ) || isset( $prices[ $id ] ) ) {
			continue;
		}
		$p = wc_get_product( $id );
		if ( $p && $p->is_visible() && $p->is_purchasable() && $p->is_in_stock() ) {
			$prices[ $id ] = (float) pm_display_price( $p );
		}
	}
	$rem = $prog && 'progress' === $prog['state'] ? (float) $prog['remaining'] : null;
	return \Pivomart\CartSuggest::order_featured( $prices, $rem );
}

/** Çekmece için öneri verisi (istemcide textContent ile basılır). */
add_filter(
	'pm_mini_cart_data',
	static function ( array $data ) {
		$data['suggest'] = array();
		foreach ( pm_cart_suggest_ids( (int) Settings::get( 'cart.drawer_suggest', 4 ) ) as $id ) {
			$p   = wc_get_product( $id );
			$img = wp_get_attachment_image_src( (int) $p->get_image_id(), PM_IMG );
			$data['suggest'][] = array(
				'id'    => $id,
				'name'  => html_entity_decode( wp_strip_all_tags( $p->get_name() ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ), // İstemcide textContent ile yazılır (&amp; → &).
				'price' => Facts::money( pm_display_price( $p ) ),
				'url'   => $p->get_permalink(),
				'img'   => $img ? $img[0] : '',
				'ajax'  => $p->is_type( 'simple' ),
				'qty'   => pm_min_add_qty( $p ), // En az / paket adedi: + düğmesi bu adetle ekler.
			);
		}
		return $data;
	}
);

/* ───────────── Sepet ve ödeme sayfaları ───────────── */

function pm_steps( int $active ): void {
	$steps = array( 1 => pm_txt( 'cart_step_1' ), 2 => pm_txt( 'cart_step_2' ), 3 => pm_txt( 'cart_step_3' ) );
	echo '<ol class="pm-steps">';
	foreach ( $steps as $i => $label ) {
		echo '<li class="' . ( $i < $active ? 'is-done' : ( $i === $active ? 'is-current' : '' ) ) . '"' . ( $i === $active ? ' aria-current="step"' : '' ) . '><span>' . (int) $i . '</span><em>' . esc_html( $label ) . '</em></li>';
	}
	echo '</ol>';
}

function pm_free_ship_bar(): void {
	$p = Facts::cart_progress();
	if ( ! $p ) {
		return;
	}
	$txt = 'free' === $p['state'] ? pm_txt( 'cart_free_done' ) : pm_txt( 'cart_free_left', array( 'kalan' => Facts::money( (float) $p['remaining'] ) ) );
	echo '<div class="pm-fsbar' . ( 'free' === $p['state'] ? ' is-free' : '' ) . '" role="status">' . pm_icon( 'truck' ) . '<div class="pm-fsbar__in"><span>' . esc_html( $txt ) . '</span><span class="pm-fsbar__bar"><i style="width:' . (int) $p['percent'] . '%"></i></span></div></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

add_action( 'woocommerce_before_cart', static fn() => pm_steps( 1 ), 5 );
add_action( 'woocommerce_before_checkout_form', static fn() => pm_steps( 2 ), 1 );
add_action( 'woocommerce_before_thankyou', static fn() => pm_steps( 3 ), 1 );
add_action( 'woocommerce_before_cart_table', 'pm_free_ship_bar', 5 );
add_action( 'woocommerce_review_order_before_payment', 'pm_free_ship_bar', 5 );

// Sepet sayfası: "Ücretsiz kargo için şunları da ekleyebilirsin" / "Bunları da beğenebilirsin".
add_action(
	'pm_after_wc_content',
	static function () {
		if ( ! is_cart() || ! WC()->cart || WC()->cart->is_empty() ) {
			return;
		}
		$ids = pm_cart_suggest_ids( (int) Settings::get( 'cart.page_suggest', 4 ) );
		if ( ! $ids ) {
			return;
		}
		$p    = Facts::cart_progress();
		$head = $p && 'progress' === $p['state'] ? pm_txt( 'cart_suggest_free', array( 'kalan' => Facts::money( (float) $p['remaining'] ) ) ) : pm_txt( 'cart_suggest_title' );
		pm_loop_begin( 'cart_suggest' );
		// Sütun sayısı = önerilen ürün sayısı (en çok 6): 4 ürün tüm genişliğe yayılır, köşeye sıkışmaz.
		$cols = min( 6, count( $ids ) );
		echo '<section class="pm-pd__sec pm-cart-suggest" style="--pm-sug-lg:' . (int) $cols . ';--pm-sug-md:' . (int) min( 3, $cols ) . '">' . ( '' !== $head ? '<div class="pm-sec-head"><h2 class="pm-sec-head__t">' . esc_html( $head ) . '</h2></div>' : '' ) . '<ul class="products">'; // phpcs:ignore WordPress.Security.EscapeOutput
		foreach ( $ids as $id ) {
			echo \Pivomart\Render::structural( 'product-card', array( 'product' => wc_get_product( $id ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</ul></section>';
	}
);

/*
 * Sepet/ödeme sadeleştirme (Pivomart → Sepet ve ödeme):
 * - "Gönderim bedelini hesapla" gizlenir; kargo ücreti adres beklemeden ara toplamın altında görünür.
 * - Ödeme sayfasında üstteki kupon kutusu gizlenir (kupon sepette kullanılabilir).
 */
add_filter( 'option_woocommerce_enable_shipping_calc', static fn( $v ) => ! is_admin() && Settings::get( 'cart.simple_shipping', true ) ? 'no' : $v );
add_filter( 'option_woocommerce_shipping_cost_requires_address', static fn( $v ) => ! is_admin() && Settings::get( 'cart.simple_shipping', true ) ? 'no' : $v );
// Ücretsiz kargo hakkı varsa ücretli kargo seçenekleri gösterilmez, ücretsiz seçenek kendiliğinden seçili gelir.
// (Mağazadan teslim gibi ücretsiz alternatifler kalır; ücretsiz seçenek yoksa hiçbir şey değişmez.)
add_filter(
	'woocommerce_package_rates',
	static function ( $rates ) {
		$free = array_filter( (array) $rates, static fn( $r ) => $r instanceof WC_Shipping_Rate && (float) $r->get_cost() <= 0 );
		$ship = array_filter( $free, static fn( $r ) => ! in_array( $r->get_method_id(), array( 'local_pickup', 'pickup_location' ), true ) );
		return $ship ? $free : $rates;
	},
	100
);
// Adres girilmemişse teslimat ülkesi mağaza ülkesi kabul edilir → kargo ücreti (ya da "Bedava") ara toplamın altında hemen görünür.
add_action(
	'woocommerce_before_calculate_totals',
	static function () {
		if ( is_admin() && ! wp_doing_ajax() ) {
			return;
		}
		$c = WC()->customer;
		if ( ! $c || ! Settings::get( 'cart.simple_shipping', true ) ) {
			return;
		}
		if ( ! $c->get_shipping_country() ) {
			$c->set_shipping_country( WC()->countries->get_base_country() );
		}
		if ( ! $c->has_calculated_shipping() ) {
			$c->set_calculated_shipping( true );
		}
	},
	5
);
add_action(
	'wp',
	static function () {
		if ( Settings::get( 'cart.checkout_coupon_hidden', true ) ) {
			remove_action( 'woocommerce_before_checkout_form', 'woocommerce_checkout_coupon_form', 10 );
		}
	}
);

/** Özet kutusunun altında kısa güven listesi (ürün sayfası güven kutularının başlıkları; bilgisi eksik satır gizlenir). */
function pm_cart_trust(): void {
	$out = '';
	foreach ( (array) Settings::get( 'product.trust', array() ) as $t ) {
		$title = Facts::text( (string) ( $t['title'] ?? '' ) );
		if ( $title ) {
			$out .= '<li>' . pm_icon( sanitize_key( (string) ( $t['icon'] ?? 'check' ) ) ) . '<span>' . esc_html( $title ) . '</span></li>';
		}
	}
	if ( $out ) {
		echo '<ul class="pm-cart-trust">' . $out . '</ul>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}
// Sepet ve ödeme: sürprizsiz bilgi (Merchant uyumu) — kargo/iade metinleri tek kaynaktan.
add_action( 'woocommerce_after_cart_totals', 'pm_cart_trust' );
add_action( 'woocommerce_review_order_after_payment', 'pm_cart_trust' );

// Ödeme özeti: ürün adının yanında küçük görsel (yalnız ödeme sayfası ve onun AJAX yenilemesi).
add_filter(
	'woocommerce_cart_item_name',
	static function ( $name, $cart_item ) {
		if ( ! is_checkout() || is_wc_endpoint_url() || empty( $cart_item['data'] ) || ! $cart_item['data'] instanceof WC_Product ) {
			return $name;
		}
		return '<span class="pm-co__thumb">' . $cart_item['data']->get_image( PM_IMG ) . '</span>' . $name;
	},
	10,
	2
);

// Woo stilleri sepet/ödeme/hesapta da kaldırılır; görünüm cart-pages bileşeninden (CSS) gelir.
add_filter( 'woocommerce_enqueue_styles', '__return_empty_array', 20 );
add_filter(
	'pm_request_components',
	static function ( array $ids ) {
		if ( is_cart() || is_checkout() || is_account_page() || ( pm_wishlist_page() && is_page( pm_wishlist_page()->ID ) ) ) {
			$ids[] = 'cart-pages';
			$ids[] = 'product-card';
		}
		return $ids;
	}
);

// Sepet sayfası küçük görseli: kırpılmamış boyut (tedarikçi görselinin kenarı kesilmesin).
add_filter(
	'woocommerce_cart_item_thumbnail',
	static fn( $html, $cart_item ) => ! empty( $cart_item['data'] ) && $cart_item['data'] instanceof WC_Product ? $cart_item['data']->get_image( PM_IMG ) : $html,
	10,
	2
);

// En son eklenen ürün sepette (çekmece, sepet sayfası, ödeme özeti) her zaman en üstte; adedi artırılan da üste çıkar.
add_action(
	'woocommerce_add_to_cart',
	static function ( $key ) {
		$cart = WC()->cart;
		$all  = $cart ? $cart->get_cart_contents() : array();
		if ( ! isset( $all[ $key ] ) || array_key_first( $all ) === $key ) {
			return;
		}
		$item = $all[ $key ];
		unset( $all[ $key ] );
		$cart->set_cart_contents( array( $key => $item ) + $all );
	},
	99
);

/*
 * Tek ülkeye satış yapılıyorsa (WooCommerce → Satış yapılan ülkeler) ülke alanı formlarda gizlenir
 * (ödeme, Hesabım → Adresler). Alan formda kalır — WooCommerce vergi/kargo/il listesi için gerekir.
 */
$pm_hide_country = static function ( $fields ) {
	$allowed = function_exists( 'WC' ) && WC()->countries ? WC()->countries->get_allowed_countries() : array();
	if ( 1 !== count( $allowed ) ) {
		return $fields;
	}
	foreach ( array( 'billing_country', 'shipping_country', 'country' ) as $k ) {
		if ( isset( $fields[ $k ] ) ) {
			$fields[ $k ]['class'][] = 'pm-hidden-field';
		}
	}
	return $fields;
};
add_filter( 'woocommerce_billing_fields', $pm_hide_country, 30 );
add_filter( 'woocommerce_shipping_fields', $pm_hide_country, 30 );

/*
 * WooCommerce'in sepet/ödemede en çok görünen metinleri panelden (Pivomart → Metinler → WooCommerce metinleri).
 * Yalnız 'woocommerce' alan adı + sabit eşleme; yönetici değiştirmediyse WooCommerce çevirisi aynen kalır.
 */
add_filter(
	'gettext_woocommerce',
	static function ( $translation, $text ) {
		static $map = array(
			'Coupon code'                   => 'wc_coupon_code',
			'Enter your coupon code'        => 'wc_coupon_enter',
			'Apply coupon'                  => 'wc_apply_coupon',
			'Have a coupon?'                => 'wc_have_coupon',
			'Click here to enter your code' => 'wc_coupon_click',
			'Update cart'                   => 'wc_update_cart',
			'Proceed to checkout'           => 'wc_proceed_checkout',
			'Cart totals'                   => 'wc_cart_totals',
			'Your cart is currently empty.' => 'wc_cart_empty',
			'Return to shop'                => 'wc_return_shop',
			'Product'                       => 'wc_product',
			'Price'                         => 'wc_price',
			'Quantity'                      => 'wc_quantity',
			'Subtotal'                      => 'wc_subtotal',
			'Shipping'                      => 'wc_shipping',
			'Total'                         => 'wc_total',
			'Billing details'               => 'wc_billing_details',
			'Ship to a different address?'  => 'wc_ship_different',
			'Additional information'        => 'wc_additional_info',
			'Place order'                   => 'wc_place_order',
		);
		static $busy = false;
		if ( ! isset( $map[ $text ] ) || $busy || ( is_admin() && ! wp_doing_ajax() ) ) {
			return $translation;
		}
		$busy = true;
		$own  = Settings::get( 'texts.' . $map[ $text ] );
		$out  = is_string( $own ) ? pm_txt( $map[ $text ] ) : $translation;
		$busy = false;
		return $out;
	},
	10,
	2
);

/*
 * Ara toplam KDV dahil: sepet ve ödeme sayfasında tutarın yanında "(KDV dahil)" (fiyatlar KDV dahil girildiğinde
 * WooCommerce bu notu kendisi eklemez). Çekmece kendi etiketini taşır; tutarı ajax.php'de bu filtre olmadan üretilir.
 */
add_filter(
	'woocommerce_cart_subtotal',
	static function ( $html, $compound, $cart ) {
		$note = pm_txt( 'cart_vat_incl' );
		if ( '' === $note || ! wc_tax_enabled() || ! $cart || ! $cart->display_prices_including_tax() || WC()->is_rest_api_request() || false !== strpos( (string) $html, 'tax_label' ) ) {
			return $html;
		}
		return $html . ' <small class="tax_label">' . esc_html( $note ) . '</small>';
	},
	10,
	3
);

// Sepeti boşalt: sepet formundaki düğme (Woo'nun sepet nonce'u ile), Woo'nun güncelleme işleyicisinden önce.
add_action(
	'woocommerce_cart_actions',
	static function () {
		if ( Settings::get( 'cart.empty_button', true ) && '' !== pm_txt( 'cart_empty_all' ) ) {
			echo '<button type="submit" class="pm-btn pm-btn--sm pm-btn--ghost pm-cart-empty" name="pm_empty_cart" value="1" formnovalidate data-pm-confirm="' . esc_attr( pm_txt( 'cart_empty_confirm' ) ) . '">' . pm_icon( 'trash' ) . esc_html( pm_txt( 'cart_empty_all' ) ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput -- ikon sabit SVG.
		}
	}
);
add_action(
	'wp_loaded',
	static function () {
		if ( empty( $_POST['pm_empty_cart'] ) || ! function_exists( 'WC' ) || ! WC()->cart ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		if ( ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['woocommerce-cart-nonce'] ?? '' ) ), 'woocommerce-cart' ) ) {
			return;
		}
		WC()->cart->empty_cart();
		wc_add_notice( pm_txt( 'cart_emptied' ) );
		wp_safe_redirect( wc_get_cart_url() );
		exit;
	},
	19
);

// Boş sepet metni (Sepet ve ödeme → Sepet boşken gösterilecek metin): WooCommerce'in "Sepetiniz şu anda boş" iletisi
// yerine. Boşsa WooCommerce/tema metni.
add_filter(
	'wc_empty_cart_message',
	static function ( $msg ) {
		$t = trim( (string) Settings::get( 'cart.empty_text', '' ) );
		return '' !== $t ? esc_html( $t ) : $msg;
	}
);
