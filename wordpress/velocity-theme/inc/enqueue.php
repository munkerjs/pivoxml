<?php
/**
 * Varlıklar: tema CSS/JS + marka renk değişkenleri + Google Fonts.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Google Fonts'ta ailenin GERÇEKTEN sunduğu ağırlıklar ('' = yalnız varsayılan 400). */
function vt_font_weights( $family ) {
	$map = array(
		'Lato'             => '400;700',
		'DM Serif Display' => '',
		'Playfair Display' => '400;500;600;700',
	);
	if ( isset( $map[ $family ] ) ) {
		return $map[ $family ];
	}
	// Yalnız Google'da 400–700 tüm ağırlıkları DOĞRULANMIŞ aileler (curl ile 200; sihirbazın FONT_PAIRS listesi).
	$full = array( 'Poppins', 'Inter', 'Montserrat', 'Open Sans', 'Manrope', 'Nunito', 'Nunito Sans', 'Sora', 'DM Sans', 'Outfit' );
	return in_array( $family, $full, true ) ? '400;500;600;700' : '';
}

add_action( 'wp_enqueue_scripts', 'vt_enqueue' );
function vt_enqueue() {
	$b = vt_brand();

	// Google Fonts (marka tipografisi), display=swap. Aile başına AYRI istek: css2 API listedeki bir aile istenen
	// ağırlıklardan birini taşımıyorsa TÜM isteği 400 ile reddeder (ör. DM Serif Display yalnız 400) → biri bozuk
	// olsa diğeri yine yüklensin. Ağırlıklar bilinen ailelerde haritadan; bilinmeyen (AI seçimi) ailede yalnız 400.
	$fams = array_values( array_unique( array_filter( array( $b['heading_font'], $b['body_font'] ) ) ) );
	foreach ( $fams as $i => $f ) {
		$w = vt_font_weights( $f );
		wp_enqueue_style( 'vt-font-' . $i, 'https://fonts.googleapis.com/css2?family=' . rawurlencode( $f ) . ( $w ? ':wght@' . $w : '' ) . '&display=swap', array(), null );
	}

	wp_enqueue_style( 'vt-theme', VT_URI . '/assets/theme.css', array(), VT_VERSION );
	wp_add_inline_style( 'vt-theme', vt_css_vars() );

	wp_enqueue_script( 'vt-theme', VT_URI . '/assets/theme.js', array( 'jquery' ), VT_VERSION, true );
	wp_localize_script( 'vt-theme', 'VT', array(
		'cartUrl'   => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/sepet' ),
		'ajaxUrl'   => admin_url( 'admin-ajax.php' ),
		// Drawer içi adet/sil AJAX'ı için nonce (vt_cart_update ucunu doğrular).
		'cartNonce' => wp_create_nonce( 'vt-cart' ),
		// Karşılaştırma tablosu verisi (inc/compare.php) + en fazla ürün.
		'compareUrl' => esc_url_raw( rest_url( 'velocity-theme/v1/compare' ) ),
		'compareMax' => VT_COMPARE_MAX,
		'compareOn'  => vt_compare_enabled(),
		// Canlı arama (inc/search.php) + arşiv AJAX gezinme (inc/filters.php).
		'searchUrl'  => esc_url_raw( rest_url( 'velocity-theme/v1/search' ) ),
		'shopAjax'   => vt_shop_ajax_enabled(),
		// Favoriler hesap senkronu (inc/wishlist.php) — yalnız girişli kullanıcıda.
		'wishSync'   => is_user_logged_in() ? array( 'url' => esc_url_raw( rest_url( 'velocity-theme/v1/wishlist' ) ), 'nonce' => wp_create_nonce( 'wp_rest' ), 'user' => get_current_user_id() ) : false,
		// JS'te metin SABİTLEMEYİZ: tema çevirilidir, etiketler buradan gider.
		'i18n'      => array(
			'inList'    => __( 'In list', 'velocity-theme' ),
			'wish'      => __( 'Add to Wishlist', 'velocity-theme' ),
			'addCart'   => __( 'Add to cart', 'velocity-theme' ),
			'compare'   => __( 'Compare', 'velocity-theme' ),
			'copied'    => __( 'Link copied', 'velocity-theme' ),
			'cartError' => __( 'Could not update the cart. Please try again.', 'velocity-theme' ),
			'remove'    => __( 'Remove item', 'velocity-theme' ),
			'qtyMinus'  => __( 'Decrease quantity', 'velocity-theme' ),
			'qtyPlus'   => __( 'Increase quantity', 'velocity-theme' ),
			'sortTitle' => __( 'Sort products', 'velocity-theme' ),
			'cmpTitle'  => __( 'Product Comparison', 'velocity-theme' ),
			'cmpDiff'   => __( 'Show only differences', 'velocity-theme' ),
			'cmpShare'  => __( 'Copy link', 'velocity-theme' ),
			'cmpClear'  => __( 'Clear list', 'velocity-theme' ),
			'cmpOpen'   => __( 'Compare now', 'velocity-theme' ),
			/* translators: %d: number of products in the comparison list */
			'cmpCount'  => __( '%d products in comparison', 'velocity-theme' ),
			/* translators: %d: maximum number of products */
			'cmpMax'    => __( 'You can compare up to %d products.', 'velocity-theme' ),
			'cmpEmpty'  => __( 'Your comparison list is empty. Use the Compare button on product pages.', 'velocity-theme' ),
			'cmpError'  => __( 'Could not load the comparison. Please try again.', 'velocity-theme' ),
			'close'     => __( 'Close', 'velocity-theme' ),
			'loading'   => __( 'Loading…', 'velocity-theme' ),
			'srProducts' => __( 'Products', 'velocity-theme' ),
			'srCats'     => __( 'Categories', 'velocity-theme' ),
			'srAll'      => __( 'See all results', 'velocity-theme' ),
			'srNone'     => __( 'No products found.', 'velocity-theme' ),
			'srOut'      => __( 'Out of stock', 'velocity-theme' ),
		),
	) );

	if ( is_singular() && comments_open() && get_option( 'thread_comments' ) ) {
		wp_enqueue_script( 'comment-reply' );
	}
}

/** Marka renkleri + tipografi → CSS değişkenleri. */
function vt_css_vars() {
	$b   = vt_brand();
	$css = sprintf(
		':root{--vt-accent:%1$s;--vt-accent-ink:%2$s;--vt-primary:%3$s;--vt-primary-ink:%4$s;--vt-bg:%5$s;--vt-text:%6$s;--vt-font-h:%7$s;--vt-font-b:%8$s;}',
		esc_attr( $b['accent'] ),
		esc_attr( vt_contrast( $b['accent'] ) ),
		esc_attr( $b['primary'] ),
		esc_attr( vt_contrast( $b['primary'] ) ),
		esc_attr( $b['bg'] ),
		esc_attr( $b['text'] ),
		"'" . esc_attr( $b['heading_font'] ) . "',system-ui,sans-serif",
		"'" . esc_attr( $b['body_font'] ) . "',system-ui,sans-serif"
	);
	// Katalog sütun sayıları CSS değişkeni olarak: grid'i tek yerden, kırılım başına yönetiriz
	// (eskiden CSS'te repeat(4,…) SABİTTİ ve loop_shop_columns filtresinin görsel etkisi yoktu).
	$c   = vt_columns_conf();
	$css .= sprintf(
		':root{--vt-cols:%d;--vt-cols-tablet:%d;--vt-cols-mobile:%d;}',
		$c['desktop'],
		$c['tablet'],
		$c['mobile']
	);
	// Katalog düzen oranı: sidebar/içerik genişlik payı (3-9 veya 4-8).
	$ratio = vt_catalog_ratio();
	$css  .= sprintf( ':root{--vt-sidebar-fr:%dfr;--vt-content-fr:%dfr;}', $ratio[0], $ratio[1] );
	// Konteyner genişlikleri (panelden ayarlanabilir): içerik+footer (--vt-wrap) ve header (--vt-hdr-wrap).
	$w    = vt_widths_conf();
	$css .= sprintf( ':root{--vt-wrap:%dpx;--vt-hdr-wrap:%dpx;}', $w['content'], $w['header'] );
	// Ürün kartı tasarım deseni (grid/carousel/kategori aynı). Değerler sabit preset/enum haritasından → güvenli.
	$card = vt_card_conf();
	$css .= sprintf(
		':root{--vt-card-bg:%s;--vt-card-border:%s;--vt-card-shadow:%s;--vt-card-radius:%s;--vt-card-pad:%s;--vt-card-img-fit:%s;--vt-card-align:%s;--vt-card-btn-op:%s;--vt-card-star-mi:%s;}',
		$card['bg'], $card['border'], $card['shadow'], $card['radius'], $card['pad'], $card['img_fit'], $card['align'], $card['btn_op'], $card['star_mi']
	);
	return $css;
}

/** Editör tarafında da aynı stil (blok editör). */
add_action( 'admin_init', 'vt_editor_styles' );
function vt_editor_styles() {
	add_editor_style( 'assets/theme.css' );
}
