<?php
/**
 * WooCommerce entegrasyonu — sarmalayıcı markup + sağdan sepet (offcanvas).
 * NOT: WC şablonları override EDİLMEZ; yalnız sarmalayıcı + AJAX + stil.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* ---------------------------------------------- sarmalayıcı (container) */
remove_action( 'woocommerce_before_main_content', 'woocommerce_output_content_wrapper', 10 );
remove_action( 'woocommerce_after_main_content', 'woocommerce_output_content_wrapper_end', 10 );

/**
 * Mağaza kenar çubuğu bu istekte gösterilecek mi?
 * Yalnız ürün arşivlerinde ve satıcı oraya gerçekten bir widget koyduysa (filtre/katmanlı gezinme).
 */
function vt_shop_has_sidebar() {
	if ( ! function_exists( 'is_shop' ) ) {
		return false;
	}
	if ( ! ( is_shop() || is_product_taxonomy() ) ) {
		return false;
	}
	// Satıcının widget'ı varsa onu; yoksa WooCommerce'in kategori widget'ını basarız
	// (bkz. sidebar-shop.php) → sütun her hâlükârda kategorilerle dolu.
	return is_active_sidebar( 'shop-sidebar' ) || class_exists( 'WC_Widget_Product_Categories' );
}

add_action( 'woocommerce_before_main_content', 'vt_woo_wrapper_start', 10 );
function vt_woo_wrapper_start() {
	echo '<div class="vt-wrap vt-woo-wrap' . ( vt_shop_has_sidebar() ? ' vt-has-sidebar' : '' ) . '"><main id="main" class="vt-main">';
}
// Kategori/arşiv ürün görseli: kırpılmış `woocommerce_thumbnail` (WC hard-crop → ör. 252x400, ürünün
// yarısı kesik) yerine ürün detayındaki KIRPILMAMIŞ `woocommerce_single`'ı kullan. Kart CSS'i
// (object-fit:contain) kare alana sığdırır → detayla AYNI görsel, kırpma yok. srcset korunur, mevcut
// ürünler için yeniden-üretim (regenerate) gerekmez (single görseli zaten var).
add_filter( 'single_product_archive_thumbnail_size', 'vt_archive_thumb_size' );
function vt_archive_thumb_size( $size ) {
	return 'woocommerce_single';
}

add_action( 'woocommerce_after_main_content', 'vt_woo_wrapper_end', 10 );
function vt_woo_wrapper_end() {
	echo '</main>';
	if ( vt_shop_has_sidebar() ) {
		// Mobilde kenar çubuğu sol offcanvas olur (Filtreler butonu açar) → perde de gerekli.
		echo '<div class="vt-filters-overlay"></div>';
		get_sidebar( 'shop' );
	}
	echo '</div>';
}

/* -------- arşiv toolbar (sonuç sayısı + sıralama + Filtreler butonu) --------
 * WooCommerce sonuç sayısını (öncelik 20) ve sıralamayı (öncelik 30) `woocommerce_before_shop_loop`
 * ile basar. Bunları tek bir flex sarmalayıcıya alıyoruz → float kaynaklı mobil zıplama biter;
 * mobilde "Filtreler" butonu sıralamanın yanında, sol offcanvas'ı açar. */
add_action( 'woocommerce_before_shop_loop', 'vt_shop_toolbar_open', 19 );
function vt_shop_toolbar_open() {
	echo '<div class="vt-shop-toolbar">';
}
add_action( 'woocommerce_before_shop_loop', 'vt_shop_toolbar_close', 31 );
function vt_shop_toolbar_close() {
	if ( vt_shop_has_sidebar() ) {
		echo '<button type="button" class="vt-filters-toggle">' . vt_icon( 'filter' ) . '<span>' . esc_html__( 'Filters', 'velocity-theme' ) . '</span></button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';
}

/**
 * Boş arşivde (0 ürün) `woocommerce_before_shop_loop` HİÇ çalışmaz (döngü şablonu koşullu) → toolbar
 * ve "Filtreler" butonu basılmazdı; mobilde kullanıcı filtreyi açamaz, alt kategoriye geçemezdi.
 * Bu yüzden ürün-yok durumunda da Filtreler butonunu basıyoruz (masaüstünde CSS ile gizli).
 */
add_action( 'woocommerce_no_products_found', 'vt_shop_toolbar_empty', 5 );
function vt_shop_toolbar_empty() {
	if ( vt_shop_has_sidebar() ) {
		echo '<div class="vt-shop-toolbar vt-shop-toolbar--empty"><button type="button" class="vt-filters-toggle">' . vt_icon( 'filter' ) . '<span>' . esc_html__( 'Filters', 'velocity-theme' ) . '</span></button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}

/**
 * Kenar çubuğunu KENDİMİZ (sarmalayıcının içinde) basıyoruz: WooCommerce'in `woocommerce_sidebar`
 * kancası `woocommerce_after_main_content`'ten SONRA çalışır, yani container kapandıktan sonra —
 * widget'lar sayfanın dışına düşerdi. Kancayı boşaltmazsak kenar çubuğu iki kez basılır.
 */
remove_action( 'woocommerce_sidebar', 'woocommerce_get_sidebar', 10 );

/** Arşiv sütun sayısı — Velocity ayarından (masaüstü değeri; tablet/mobil CSS değişkeniyle). */
add_filter( 'loop_shop_columns', 'vt_loop_columns' );
function vt_loop_columns() {
	$c = vt_columns_conf();
	return $c['desktop'];
}

/** Sayfa başına ürün — Velocity ayarından (vst_settings.shop_per_page, 1-96). Ayar yoksa WC varsayılanı
 *  korunur (AI Mağaza Kurucu + Velocity ayarları bu değeri yazar). */
add_filter( 'loop_shop_per_page', 'vt_shop_per_page', 20 );
function vt_shop_per_page( $per_page ) {
	$s = get_option( 'vst_settings', array() );
	$n = is_array( $s ) ? (int) ( $s['shop_per_page'] ?? 0 ) : 0;
	return ( $n >= 1 && $n <= 96 ) ? $n : $per_page;
}

/**
 * Kategori/arşiv açıklamasını ürünlerin + SAYFALAMANIN SONRASINA taşı (WC varsayılanı: döngüden ÖNCE).
 * WC'nin üstteki iki açıklama kancasını kaldır, `woocommerce_after_shop_loop`'ta (sayfalama=10 sonrası) bas.
 */
remove_action( 'woocommerce_archive_description', 'woocommerce_taxonomy_archive_description', 10 );
remove_action( 'woocommerce_archive_description', 'woocommerce_product_archive_description', 10 );
add_action( 'woocommerce_after_shop_loop', 'vt_archive_description_after', 20 );
function vt_archive_description_after() {
	if ( ! is_shop() && ! is_product_taxonomy() ) {
		return;
	}
	echo '<div class="vt-archive-desc">';
	woocommerce_taxonomy_archive_description(); // kategori/etiket terim açıklaması (koşulu içeride)
	woocommerce_product_archive_description();   // mağaza (shop) sayfası açıklaması (koşulu içeride)
	echo '</div>';
}

/**
 * Boş sepet — WC'nin sade "Sepetiniz şu anda boş" bildirimini ikon + başlık + metin + "Alışverişe Başla"
 * ile zengin bir boş-durum'a çevirir. (WC'nin kendi "Mağazaya dön" butonu cart-empty.php'de kalır, temada
 * stillenir.) NOT: mağaza "Çok Yakında" modundaysa WC coming-soon sayfası çıkar; o ayrı (comingSoon ayarı).
 */
remove_action( 'woocommerce_cart_is_empty', 'wc_empty_cart_message', 10 );
add_action( 'woocommerce_cart_is_empty', 'vt_empty_cart', 10 );
function vt_empty_cart() {
	?>
	<div class="vt-empty-cart">
		<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>
		<h2><?php esc_html_e( 'Your cart is empty', 'velocity-theme' ); ?></h2>
		<p><?php esc_html_e( 'Your cart has no products yet. Time to explore!', 'velocity-theme' ); ?></p>
	</div>
	<?php
}

/** Ürün kartına "Sepete Ekle" dışında hover aksiyon alanı için sarmalayıcı sınıf. */
add_filter( 'woocommerce_post_class', 'vt_product_class', 10, 2 );
function vt_product_class( $classes ) {
	$classes[] = 'vt-card';
	return $classes;
}

/* ---------------------------------------------- ilgili ürünler başlığı */

/** "Related products" → "Benzer Ürünler" (çevirili). WC şablonu override edilmeden filtre ile. */
add_filter( 'woocommerce_product_related_products_heading', 'vt_related_heading' );
function vt_related_heading() {
	return __( 'Similar Products', 'velocity-theme' );
}
add_filter( 'woocommerce_product_upsells_products_heading', 'vt_upsells_heading' );
function vt_upsells_heading() {
	return __( 'You May Also Like', 'velocity-theme' );
}

/**
 * Benzer ürünler ürün detay altında SLIDER (yatay kaydırma, 6 yan yana — CSS). Kaydıracak ürün olsun
 * diye adet 12'ye, sütun 6'ya çıkarılır (CSS zaten flex slider'a çeviriyor).
 */
add_filter( 'woocommerce_output_related_products_args', 'vt_related_args' );
function vt_related_args( $args ) {
	$args['posts_per_page'] = 12;
	$args['columns']        = 6;
	return $args;
}

/* ---------------------------------------------- kart adet inputu (parametrik) */

/**
 * Ürün kartına adet +/- inputu (yalnız ayar açıksa: vst_settings.card_qty). Basit ürünlerde,
 * sepete-ekle butonundan HEMEN önce. JS (theme.js) input değerini butonun data-quantity'sine
 * yazar → WooCommerce AJAX sepete-ekle o adedi kullanır.
 */
add_action( 'woocommerce_after_shop_loop_item', 'vt_loop_qty', 9 );
function vt_loop_qty() {
	if ( ! vt_card_qty_enabled() ) {
		return;
	}
	global $product;
	if ( ! $product instanceof WC_Product || ! $product->is_purchasable() || ! $product->is_in_stock() ) {
		return;
	}
	// Varyasyonlu/gruplu ürün kartında adet anlamsız (varyasyon sayfada seçilir).
	if ( ! $product->is_type( 'simple' ) ) {
		return;
	}
	echo '<div class="vt-loop-qty" data-min="1">';
	echo '<button type="button" class="vt-qminus" aria-label="' . esc_attr__( 'Decrease', 'velocity-theme' ) . '">−</button>';
	echo '<input type="number" class="vt-qval" value="1" min="1" step="1" inputmode="numeric" aria-label="' . esc_attr__( 'Quantity', 'velocity-theme' ) . '">';
	echo '<button type="button" class="vt-qplus" aria-label="' . esc_attr__( 'Increase', 'velocity-theme' ) . '">+</button>';
	echo '</div>';
}

/* ---------------------------------------------- sağdan sepet (offcanvas) */

/**
 * Arşivde AJAX sepete-ekle açık olsun (drawer'ın anlamı bu). YALNIZ ÖN YÜZDE zorlarız:
 * yönetimde de zorlasaydık WooCommerce > Ayarlar > Ürünler'deki kutu her zaman işaretli görünür,
 * satıcı kapatsa bile geri gelirdi (yalan söyleyen arayüz).
 */
add_filter( 'pre_option_woocommerce_enable_ajax_add_to_cart', 'vt_force_ajax_add' );
function vt_force_ajax_add( $value ) {
	return is_admin() ? $value : 'yes';
}

/**
 * Stok SAYISINI ön yüzde ASLA gösterme (istek): "12 adet stokta" yerine yalnız "Stokta var/yok".
 * WooCommerce'in stok gösterim biçimini ön yüzde 'no_amount'a zorlarız (yönetimde satıcının seçtiği
 * değer korunur → ayar arayüzü yalan söylemez). vt_force_ajax_add ile aynı desen.
 */
add_filter( 'pre_option_woocommerce_stock_format', 'vt_force_stock_no_amount' );
function vt_force_stock_no_amount( $value ) {
	return is_admin() ? $value : 'no_amount';
}

/**
 * Basit ürünler (arşiv + tekil) AJAX ile eklenir → sağdan drawer açılır, WooCommerce zaten "sepete
 * eklendi" notice'ı BASMAZ (AJAX yolunda notice üretilmez). Bu yüzden notice'ı GLOBAL bastırmıyoruz:
 * varyasyonlu/gruplu ürünler tam-sayfa POST ile eklenir (drawer açılmaz) → orada WC notice TEK geri
 * bildirimdir, susturursak kullanıcı hiç geri bildirim alamazdı. Karttaki JS-eklemeli "Sepetim/View
 * cart" linki ise gereksiz (drawer var) → yalnız o theme.css'te gizlenir (.woocommerce a.added_to_cart).
 */

/* ---------------------------------------------- mobil alt sabit menü */

/** Mobilde altta sabit sekme çubuğu: Mağaza · Sepet · Favoriler · Hesabım. Sepet sekmesi
 *  .vt-cart-toggle sınıfıyla mevcut drawer'ı açar (yeni JS gerekmez). Favoriler hedefi yoksa atlanır. */
add_action( 'wp_footer', 'vt_mobile_tabbar' );
function vt_mobile_tabbar() {
	if ( is_admin() ) {
		return;
	}
	$wc    = class_exists( 'WooCommerce' );
	$shop  = $wc ? wc_get_page_permalink( 'shop' ) : home_url( '/magaza' );
	$acc   = $wc ? wc_get_page_permalink( 'myaccount' ) : wp_login_url();
	$cart  = $wc && function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/sepet' );
	$count = ( $wc && WC()->cart ) ? WC()->cart->get_cart_contents_count() : 0;

	echo '<nav class="vt-mobtabs" aria-label="' . esc_attr__( 'Mobile navigation', 'velocity-theme' ) . '">';
	echo '<a class="vt-mobtab" href="' . esc_url( $shop ) . '">' . vt_icon( 'menu' ) . '<span>' . esc_html__( 'Shop', 'velocity-theme' ) . '</span></a>';
	if ( $wc ) {
		echo '<a class="vt-mobtab vt-cart-toggle" href="' . esc_url( $cart ) . '">' . vt_icon( 'cart' ) . '<span class="vt-mobtab-count">' . esc_html( $count ) . '</span><span>' . esc_html__( 'Cart', 'velocity-theme' ) . '</span></a>';
	}
	// Favoriler = tema-içi localStorage offcanvas (header kalbiyle AYNI) → sunucu sayfasına GİTMEZ, sağdan açar.
	echo '<a class="vt-mobtab vt-wishlist-toggle" href="#">' . vt_icon( 'heart' ) . '<span class="vt-mobtab-count vt-wish-count"></span><span>' . esc_html__( 'Wishlist', 'velocity-theme' ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<a class="vt-mobtab" href="' . esc_url( $acc ) . '">' . vt_icon( 'user' ) . '<span>' . esc_html__( 'Account', 'velocity-theme' ) . '</span></a>';
	echo '</nav>';
}

add_action( 'wp_footer', 'vt_cart_drawer' );
function vt_cart_drawer() {
	if ( ! class_exists( 'WooCommerce' ) || is_admin() ) {
		return;
	}
	// Perdenin görünürlüğü CSS'te body.vt-cart-open ile yönetilir (bkz. theme.css) — `hidden`
	// özniteliği KULLANILMAZ; JS onu geri koymayı unutursa site tıklanamaz hale gelirdi.
	echo '<div class="vt-cart-overlay"></div>';
	echo '<aside class="vt-cart-drawer" role="dialog" aria-modal="true" aria-hidden="true" aria-label="' . esc_attr__( 'My Cart', 'velocity-theme' ) . '">';
	echo '<div class="vt-cart-head"><span>' . esc_html__( 'My Cart', 'velocity-theme' ) . '</span>';
	echo '<button type="button" class="vt-cart-close" aria-label="' . esc_attr__( 'Close', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_cart_body_html(); // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_cart_foot_html(); // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</aside>';
}

/**
 * Favoriler (wishlist) offcanvas — sağdan açılır, tema-içi localStorage listesinden JS ile doldurulur.
 * WC gerekmez (localStorage). İçerik JS tarafında basılır (bkz. theme.js: renderWishlist).
 */
add_action( 'wp_footer', 'vt_wish_drawer' );
function vt_wish_drawer() {
	if ( is_admin() ) {
		return;
	}
	echo '<div class="vt-wish-overlay"></div>';
	echo '<aside class="vt-wish-drawer" role="dialog" aria-modal="true" aria-hidden="true" aria-label="' . esc_attr__( 'My Wishlist', 'velocity-theme' ) . '">';
	echo '<div class="vt-wish-head"><span>' . esc_html__( 'My Wishlist', 'velocity-theme' ) . '</span>';
	echo '<button type="button" class="vt-wish-close" aria-label="' . esc_attr__( 'Close', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<div class="vt-wish-body">';
	echo '<p class="vt-cart-empty vt-wish-empty">' . esc_html__( 'Your wishlist is empty.', 'velocity-theme' ) . '</p>';
	echo '<ul class="vt-wish-list"></ul>';
	echo '</div>';
	echo '</aside>';
}

/**
 * Sepet gövdesi — KENDİ flex markup'ımız (WC mini-cart şablonu override edilmez; sarmalayıcı+stil).
 * Her satır: görsel · (isim + SKU + varyasyon + adet stepper + satır tutarı) · sil. Adet stepper
 * ve sil, AJAX ile `vt_cart_update` ucuna gider → drawer yeniden basılır, sayfa yenilenmez.
 */
function vt_cart_body_html() {
	$cart = ( function_exists( 'WC' ) && WC()->cart ) ? WC()->cart : null;
	ob_start();
	echo '<div class="vt-cart-body">';
	if ( ! $cart || $cart->is_empty() ) {
		echo '<p class="vt-cart-empty">' . esc_html__( 'Your cart is currently empty.', 'velocity-theme' ) . '</p>';
		echo '</div>';
		return ob_get_clean();
	}
	echo '<ul class="vt-cart-list">';
	foreach ( $cart->get_cart() as $key => $item ) {
		$product = isset( $item['data'] ) ? $item['data'] : null;
		if ( ! $product instanceof WC_Product || ! apply_filters( 'woocommerce_widget_cart_item_visible', true, $item, $key ) ) {
			continue;
		}
		$qty       = (int) $item['quantity'];
		$permalink = $product->is_visible() ? $product->get_permalink( $item ) : '';
		$thumb     = $product->get_image( 'woocommerce_thumbnail' );
		$name      = $product->get_name();
		$sku       = $product->get_sku();
		$unit      = wc_price( wc_get_price_to_display( $product ) );
		$line      = apply_filters( 'woocommerce_cart_item_subtotal', $cart->get_product_subtotal( $product, $qty ), $item, $key );
		$meta      = wc_get_formatted_cart_item_data( $item, true );
		$tag       = $permalink ? 'a' : 'span';
		$href      = $permalink ? ' href="' . esc_url( $permalink ) . '"' : '';

		echo '<li class="vt-cart-item" data-key="' . esc_attr( $key ) . '">';
		echo '<' . $tag . ' class="vt-ci-img"' . $href . '>' . wp_kses_post( $thumb ) . '</' . $tag . '>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<div class="vt-ci-info">';
		echo '<' . $tag . ' class="vt-ci-name"' . $href . '>' . esc_html( $name ) . '</' . $tag . '>'; // phpcs:ignore WordPress.Security.EscapeOutput
		if ( $sku && vt_display( 'cart_show_sku', true ) ) {
			echo '<div class="vt-ci-sku">' . esc_html__( 'SKU', 'velocity-theme' ) . ': ' . esc_html( $sku ) . '</div>';
		}
		if ( vt_display( 'cart_show_desc', false ) && $product instanceof WC_Product ) {
			$sd = trim( wp_strip_all_tags( (string) $product->get_short_description() ) );
			if ( '' !== $sd ) {
				echo '<div class="vt-ci-desc">' . esc_html( wp_trim_words( $sd, 14 ) ) . '</div>';
			}
		}
		if ( $meta ) {
			echo '<div class="vt-ci-meta">' . wp_kses_post( $meta ) . '</div>';
		}
		echo '<div class="vt-ci-unit">' . wp_kses_post( $unit ); // phpcs:ignore WordPress.Security.EscapeOutput
		if ( $cart->display_prices_including_tax() ) {
			echo ' <small class="vt-ci-tax">' . esc_html__( '(incl. VAT)', 'velocity-theme' ) . '</small>';
		}
		echo '</div>';
		echo '<div class="vt-ci-qtyrow">';
		// Adet-paketi/hediye satırı = adet KİLİTLİ; min-adet N>1 ürünlerde +/- N'şer artar (data-step, theme.js).
		$vst_locked = ! empty( $item['vst_tier'] ) || ! empty( $item['vst_gift_for'] );
		$vst_step   = function_exists( 'vst_min_qty' ) ? max( 1, (int) vst_min_qty( $product->get_id() ) ) : 1;
		if ( $product->is_sold_individually() || $vst_locked ) {
			echo '<span class="vt-ci-qty vt-ci-qty--single">' . esc_html( $qty ) . '×</span>';
		} else {
			echo '<div class="vt-ci-qty" data-key="' . esc_attr( $key ) . '">';
			echo '<button type="button" class="vt-ci-minus" aria-label="' . esc_attr__( 'Decrease quantity', 'velocity-theme' ) . '">−</button>';
			echo '<input type="text" class="vt-ci-qval" value="' . esc_attr( $qty ) . '" data-step="' . esc_attr( $vst_step ) . '" inputmode="numeric" aria-label="' . esc_attr__( 'Quantity', 'velocity-theme' ) . '">';
			echo '<button type="button" class="vt-ci-plus" aria-label="' . esc_attr__( 'Increase quantity', 'velocity-theme' ) . '">+</button>';
			echo '</div>';
		}
		echo '<span class="vt-ci-line">' . wp_kses_post( $line ) . '</span>';
		echo '</div>'; // qtyrow
		echo '</div>'; // info
		echo '<button type="button" class="vt-ci-remove" data-key="' . esc_attr( $key ) . '" aria-label="' . esc_attr__( 'Remove item', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '</li>';
	}
	echo '</ul>';
	echo '</div>';
	return ob_get_clean();
}

/**
 * Sepet SABİT alt bloğu (drawer'ın 3. flex-child'ı): ücretsiz kargo baremi + ara toplam + butonlar.
 * Boş sepette `hidden` ile gizlenir ama DOM'da KALIR (fragment ile yerinde değiştirilebilsin diye).
 */
function vt_cart_foot_html() {
	$cart  = ( function_exists( 'WC' ) && WC()->cart ) ? WC()->cart : null;
	$empty = ! $cart || $cart->is_empty();
	ob_start();
	echo '<div class="vt-cart-foot"' . ( $empty ? ' hidden' : '' ) . '>';
	if ( ! $empty ) {
		echo vt_cart_shipbar_html( $cart ); // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<div class="vt-cart-subtotal"><span>' . esc_html__( 'Subtotal', 'velocity-theme' ) . '</span><span class="vt-cart-sub-amt">' . wp_kses_post( $cart->get_cart_subtotal() ) . '</span></div>';
		echo '<div class="vt-cart-actions">';
		echo '<a class="vt-cart-view" href="' . esc_url( wc_get_cart_url() ) . '">' . esc_html__( 'View Cart', 'velocity-theme' ) . '</a>';
		echo '<a class="vt-cart-checkout" href="' . esc_url( wc_get_checkout_url() ) . '">' . esc_html__( 'Checkout', 'velocity-theme' ) . '</a>';
		echo '</div>';
	}
	echo '</div>';
	return ob_get_clean();
}

/**
 * Ücretsiz kargo ilerleme çubuğu (WoodMart tarzı) — sepetin kargo bölgesinde eşik tanımlıysa.
 * Eşik yoksa boş döner (çubuk basılmaz). İlerleme, WC free_shipping'in kendi karşılaştırmasıyla
 * (indirim düşülmüş görüntülenen ara toplam) tutarlı hesaplanır.
 */
function vt_cart_shipbar_html( $cart ) {
	$fs        = vt_free_shipping_threshold();
	$threshold = (float) $fs['amount'];
	if ( $threshold <= 0 ) {
		return '';
	}
	$total = (float) $cart->get_displayed_subtotal();
	// WC_Shipping_Free_Shipping::is_available() ile BİREBİR: vergi-dahil gösterimde indirim VERGİSİ her
	// zaman düşülür (ignore_discounts'tan bağımsız); indirim TUTARI yalnız ignore_discounts=no iken düşülür.
	if ( $cart->display_prices_including_tax() ) {
		$total -= (float) $cart->get_discount_tax();
	}
	if ( ! $fs['ignore_discounts'] ) {
		$total -= (float) $cart->get_discount_total();
	}
	$total     = round( $total, wc_get_price_decimals() );
	$remaining = $threshold - $total;
	$pct       = max( 0, min( 100, ( $total / $threshold ) * 100 ) );
	ob_start();
	echo '<div class="vt-cart-shipbar">';
	if ( $remaining > 0 ) {
		echo '<p class="vt-shipbar-msg">' . wp_kses_post( sprintf(
			/* translators: %s: remaining amount for free shipping */
			__( 'Add %s more for <strong>free shipping</strong>!', 'velocity-theme' ),
			wc_price( $remaining )
		) ) . '</p>';
	} else {
		echo '<p class="vt-shipbar-msg vt-shipbar-msg--done">' . vt_icon( 'truck' ) . '<span>' . esc_html__( 'You have unlocked free shipping!', 'velocity-theme' ) . '</span></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '<div class="vt-shipbar-track"><span class="vt-shipbar-fill" style="width:' . esc_attr( round( $pct ) ) . '%"></span></div>';
	echo '</div>';
	return ob_get_clean();
}

/**
 * Sepetin kargo bölgesindeki EN DÜŞÜK aktif "free_shipping" eşiği. Döner: ['amount'=>float,
 * 'ignore_discounts'=>bool]. amount 0 = eşik yok → çubuk gizli. Yalnız min-tutar gerektiren
 * yöntemleri (requires: min_amount | either) dikkate alır; seçilen yöntemin ignore_discounts
 * ayarını da taşır (çubuk WC karşılaştırmasını birebir yansıtsın diye).
 */
function vt_free_shipping_threshold() {
	$none = array( 'amount' => 0.0, 'ignore_discounts' => false );
	if ( ! class_exists( 'WooCommerce' ) || ! WC()->cart || ! function_exists( 'wc_get_shipping_zone' ) ) {
		return $none;
	}
	$packages = WC()->cart->get_shipping_packages();
	if ( empty( $packages ) ) {
		return $none;
	}
	$zone = wc_get_shipping_zone( reset( $packages ) );
	if ( ! $zone ) {
		return $none;
	}
	$best = $none;
	foreach ( $zone->get_shipping_methods( true ) as $method ) {
		if ( 'free_shipping' !== $method->id ) {
			continue;
		}
		if ( ! in_array( $method->get_option( 'requires' ), array( 'min_amount', 'either' ), true ) ) {
			continue;
		}
		$amount = (float) $method->get_option( 'min_amount' );
		if ( $amount > 0 && ( $best['amount'] <= 0 || $amount < $best['amount'] ) ) {
			$best = array(
				'amount'           => $amount,
				'ignore_discounts' => 'yes' === $method->get_option( 'ignore_discounts' ),
			);
		}
	}
	// WC'de min-tutarlı free_shipping yöntemi YOKSA tema ayarına düş: `vt_free_shipping_threshold` opsiyonu
	// (mağaza kurucu/eklenti veya admin ayarlar). Böylece kargo yöntemi kurulmamış olsa da bar gösterilebilir.
	if ( $best['amount'] <= 0 ) {
		$manual = (float) get_option( 'vt_free_shipping_threshold', 0 );
		if ( $manual > 0 ) {
			$best = array( 'amount' => $manual, 'ignore_discounts' => false );
		}
	}
	return $best;
}

/**
 * Drawer içi adet güncelleme / satır silme (AJAX). qty<=0 → satırı sil. Fragment'leri döndürür
 * (body + foot + header sayaç/tutar) → drawer sayfa yenilenmeden tazelenir.
 */
add_action( 'wp_ajax_vt_cart_update', 'vt_cart_update_ajax' );
add_action( 'wp_ajax_nopriv_vt_cart_update', 'vt_cart_update_ajax' );
function vt_cart_update_ajax() {
	if ( ! class_exists( 'WooCommerce' ) || ! WC()->cart ) {
		wp_send_json_error( array( 'message' => 'no-cart' ), 400 );
	}
	check_ajax_referer( 'vt-cart', 'nonce' );
	$key = isset( $_POST['key'] ) ? wc_clean( wp_unslash( $_POST['key'] ) ) : '';
	$qty = isset( $_POST['qty'] ) ? (int) $_POST['qty'] : -1;
	if ( '' === $key || ! isset( WC()->cart->get_cart()[ $key ] ) ) {
		wp_send_json_error( array( 'message' => 'bad-key' ), 400 );
	}
	if ( $qty <= 0 ) {
		WC()->cart->remove_cart_item( $key );
	} else {
		WC()->cart->set_quantity( $key, $qty, true );
	}
	WC()->cart->calculate_totals();
	wp_send_json_success( array(
		'fragments' => apply_filters( 'woocommerce_add_to_cart_fragments', array() ),
		'cart_hash' => WC()->cart->get_cart_hash(),
	) );
}

/** AJAX sepete-ekle / adet güncelleme sonrası tazelenen parçalar: header sayaç/tutar + gövde + alt blok. */
add_filter( 'woocommerce_add_to_cart_fragments', 'vt_cart_fragments' );
function vt_cart_fragments( $fragments ) {
	$cart  = ( function_exists( 'WC' ) && WC()->cart ) ? WC()->cart : null;
	$count = $cart ? $cart->get_cart_contents_count() : 0;
	$total = $cart ? $cart->get_cart_subtotal() : '';

	$fragments['span.vt-cart-count'] = '<span class="vt-ic-count vt-cart-count">' . esc_html( $count ) . '</span>';
	$fragments['span.vt-cart-total'] = '<span class="vt-cart-total">' . wp_kses_post( $total ) . '</span>';
	// Mobil alt bar rozeti (header sayacından AYRI sınıf — header stili taşınmasın).
	$fragments['span.vt-mobtab-count'] = '<span class="vt-mobtab-count">' . esc_html( $count ) . '</span>';
	$fragments['div.vt-cart-body']     = vt_cart_body_html();
	$fragments['div.vt-cart-foot']     = vt_cart_foot_html();

	return $fragments;
}

/* ============================================================ Sepet (cart) sayfası ============================================================ */

/** Ücretsiz kargo ilerleme barını SEPET sayfasının EN ÜSTÜNE bas (drawer'daki ile aynı — istek). */
add_action( 'woocommerce_before_cart', 'vt_cart_page_shipbar', 5 );
function vt_cart_page_shipbar() {
	if ( function_exists( 'WC' ) && WC()->cart ) {
		echo '<div class="vt-cart-page-shipbar">' . vt_cart_shipbar_html( WC()->cart ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}

/**
 * KDV sırası (istek): Ara Toplam → Kargo → KDV (oran başına ayrı) → Genel Toplam. KDV-dahil mağazada WC,
 * KDV satırlarını gizleyip yalnız Genel Toplam altında "(KDV dahil ₺X)" eki gösteriyor (ekstraymış gibi).
 * Sepette hook ile Kargo ile Genel Toplam ARASINA ayrı KDV satırları ekleriz; checkout'ta bunu şablon
 * (review-order.php) yapar. Ek "(KDV dahil)" notu ise iki yüzeyde de aşağıdaki filtreyle kaldırılır.
 * Yalnız KDV-DAHİL modda satır ekleriz (KDV-hariç modda çekirdek şablon zaten basar → çift olmasın).
 */
add_action( 'woocommerce_cart_totals_before_order_total', 'vt_cart_itemized_tax_rows' );
function vt_cart_itemized_tax_rows() {
	if ( ! function_exists( 'WC' ) || ! WC()->cart || ! wc_tax_enabled() || ! WC()->cart->display_prices_including_tax() ) {
		return;
	}
	foreach ( WC()->cart->get_tax_totals() as $code => $tax ) {
		echo '<tr class="tax-rate tax-rate-' . esc_attr( sanitize_title( $code ) ) . '"><th>'
			. esc_html( $tax->label ) . '</th><td data-title="' . esc_attr( $tax->label ) . '">'
			. wp_kses_post( $tax->formatted_amount ) . '</td></tr>';
	}
}

/** Genel Toplam satırındaki "(KDV dahil ₺X)" ekini KALDIR — KDV artık ayrı satır gösteriliyor (sepet + checkout;
 *  ikisi de wc_cart_totals_order_total_html kullanır). Yalnız KDV-dahil modda ek zaten oluşur. */
add_filter( 'woocommerce_cart_totals_order_total_html', 'vt_strip_includes_tax_suffix' );
function vt_strip_includes_tax_suffix( $value ) {
	return preg_replace( '#<small class="includes_tax">.*?</small>#s', '', (string) $value );
}

/**
 * Ücretsiz kargo eşiği GEÇİLDİYSE: paketteki free_shipping DIŞINDAKİ tüm yöntemleri gizle → yalnız
 * "Kargo Ücretsiz" görünür ve otomatik seçilir (istek). Eşik geçilmediyse yöntemlere dokunma.
 */
add_filter( 'woocommerce_package_rates', 'vt_free_shipping_only', 100, 2 );
function vt_free_shipping_only( $rates, $package ) {
	$free = array();
	foreach ( $rates as $id => $rate ) {
		if ( 'free_shipping' === $rate->method_id ) {
			$free[ $id ] = $rate;
		}
	}
	return ! empty( $free ) ? $free : $rates;
}

/** Sepet "kargo hesapla" (adres tahmini) aracını gizle — tek ülke (TR); gönderim bedeli hesaplama kapalı (istek). */
add_filter( 'woocommerce_enable_shipping_calc', '__return_false' );

/** Checkout'un EN ÜSTÜNE "← Sepete Dön" geri linki (istek). */
add_action( 'woocommerce_before_checkout_form', 'vt_checkout_back_link', 5 );
function vt_checkout_back_link() {
	$cart_url = function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '';
	if ( ! $cart_url ) {
		return;
	}
	echo '<a class="vt-checkout-back" href="' . esc_url( $cart_url ) . '">'
		. '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>'
		. '<span>' . esc_html__( 'Sepete Dön', 'velocity-theme' ) . '</span></a>';
}

/** Sepet altı "Bu Fırsatı Kaçırma" — ÖNE ÇIKAN (featured) ürünler (max 12). Ayar: cart_promo_enabled (varsayılan açık). */
add_action( 'woocommerce_after_cart', 'vt_cart_promo', 20 );
function vt_cart_promo() {
	if ( ! function_exists( 'vt_display' ) || ! vt_display( 'cart_promo_enabled', true ) ) {
		return;
	}
	$ids = function_exists( 'wc_get_featured_product_ids' ) ? wc_get_featured_product_ids() : array();
	if ( empty( $ids ) ) {
		return;
	}
	$q = new WP_Query( array(
		'post_type'           => 'product',
		'post__in'            => array_slice( array_map( 'intval', $ids ), 0, 12 ),
		'orderby'             => 'post__in',
		'posts_per_page'      => 12,
		'post_status'         => 'publish',
		'ignore_sticky_posts' => true,
	) );
	if ( ! $q->have_posts() ) {
		wp_reset_postdata();
		return;
	}
	echo '<section class="vt-cart-promo"><h2 class="vt-cart-promo-h">' . esc_html( vt_cart_promo_heading() ) . '</h2>';
	echo '<ul class="products columns-4">';
	while ( $q->have_posts() ) {
		$q->the_post();
		wc_get_template_part( 'content', 'product' );
	}
	echo '</ul></section>';
	wp_reset_postdata();
}

/* ---------------------------------------------- eklenti çakışması
 * NOT: Velocity Storefront EKLENTİSİ, `function_exists('vt_header')` ile bu temayı çalışma anında
 * tespit edip kendi header/footer/side-cart render'ını ATLAR (option'a dokunulmaz → tema değişince
 * eklenti kendi chrome'una geri döner). Burada ekstra bir şey yapmaya gerek yok.
 */
