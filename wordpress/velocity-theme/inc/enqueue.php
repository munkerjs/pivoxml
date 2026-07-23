<?php
/**
 * Varlıklar: tema CSS/JS + marka renk değişkenleri + Google Fonts.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'wp_enqueue_scripts', 'vt_enqueue' );
function vt_enqueue() {
	$b = vt_brand();

	// Google Fonts (marka tipografisi) — tek istek, display=swap.
	$fams = array_unique( array_filter( array( $b['heading_font'], $b['body_font'] ) ) );
	if ( $fams ) {
		$q = array();
		foreach ( $fams as $f ) {
			$q[] = 'family=' . rawurlencode( $f ) . ':wght@400;500;600;700;800';
		}
		wp_enqueue_style( 'vt-fonts', 'https://fonts.googleapis.com/css2?' . implode( '&', $q ) . '&display=swap', array(), null );
	}

	wp_enqueue_style( 'vt-theme', VT_URI . '/assets/theme.css', array(), VT_VERSION );
	wp_add_inline_style( 'vt-theme', vt_css_vars() );

	wp_enqueue_script( 'vt-theme', VT_URI . '/assets/theme.js', array( 'jquery' ), VT_VERSION, true );
	wp_localize_script( 'vt-theme', 'VT', array(
		'cartUrl'   => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/sepet' ),
		'ajaxUrl'   => admin_url( 'admin-ajax.php' ),
		// Drawer içi adet/sil AJAX'ı için nonce (vt_cart_update ucunu doğrular).
		'cartNonce' => wp_create_nonce( 'vt-cart' ),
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
