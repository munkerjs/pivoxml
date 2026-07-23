<?php
/**
 * Tema kurulumu: destekler, menü konumları, widget alanları.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'after_setup_theme', 'vt_setup' );
function vt_setup() {
	load_theme_textdomain( 'velocity-theme', VT_DIR . '/languages' );

	// KRİTİK: load_theme_textdomain, tema klasöründe `{locale}.mo` (ör. tr_TR.mo) arar; biz ise
	// domain-önekli `velocity-theme-tr_TR.mo` yolluyoruz → klasik yükleme dosyayı BULAMAZ, yalnız
	// WP 6.7 JIT bulur. Bu yüzden site tr_TR olsa BİLE mağaza yüzü (footer başlıkları, buton adları)
	// İngilizce çıkabiliyordu — çeviri vardı ama yüklenmiyordu. Gömülü .mo'yu tam yoluyla, mevcut
	// locale için DOĞRUDAN yükle → her WP sürümünde Türkçe garanti. Multi-dil güvenli: o locale için
	// .mo yoksa yüklenmez (kaynak İngilizce kalır). load_textdomain idempotent (zaten yüklüyse birleştirir).
	$vt_locale = determine_locale();
	$vt_mofile = VT_DIR . '/languages/velocity-theme-' . $vt_locale . '.mo';
	if ( is_readable( $vt_mofile ) ) {
		load_textdomain( 'velocity-theme', $vt_mofile, $vt_locale );
	}

	add_theme_support( 'title-tag' );
	add_theme_support( 'post-thumbnails' );
	add_theme_support( 'automatic-feed-links' );
	add_theme_support( 'custom-logo', array( 'height' => 60, 'width' => 240, 'flex-height' => true, 'flex-width' => true ) );
	add_theme_support( 'html5', array( 'search-form', 'comment-form', 'comment-list', 'gallery', 'caption', 'style', 'script', 'navigation-widgets' ) );
	add_theme_support( 'align-wide' );
	add_theme_support( 'responsive-embeds' );
	add_theme_support( 'editor-styles' );
	add_theme_support( 'customize-selective-refresh-widgets' );

	// WooCommerce — şablonları biz override etmiyoruz; WC kendi şablonlarıyla render etsin.
	add_theme_support( 'woocommerce', array(
		'thumbnail_image_width' => 400,
		'single_image_width'    => 800,
		'product_grid'          => array( 'default_columns' => 4, 'min_columns' => 2, 'max_columns' => 5 ),
	) );
	add_theme_support( 'wc-product-gallery-zoom' );
	add_theme_support( 'wc-product-gallery-lightbox' );
	add_theme_support( 'wc-product-gallery-slider' );

	register_nav_menus( array(
		'primary'       => __( 'Primary Menu (header)', 'velocity-theme' ),
		'categories'    => __( 'Categories (mega menu)', 'velocity-theme' ),
		'topbar'        => __( 'Top Bar — Left', 'velocity-theme' ),
		'topbar_right'  => __( 'Top Bar — Right', 'velocity-theme' ),
		'footer_menu'   => __( 'Footer Menu', 'velocity-theme' ),
	) );
}

/** Elementor + genel içerik genişliği. */
add_action( 'after_setup_theme', 'vt_content_width', 0 );
function vt_content_width() {
	$GLOBALS['content_width'] = 1280;
}

add_action( 'widgets_init', 'vt_widgets' );
function vt_widgets() {
	register_sidebar( array(
		'name'          => __( 'Shop Sidebar', 'velocity-theme' ),
		'id'            => 'shop-sidebar',
		'description'   => __( 'Filter area shown on product archives (category/shop).', 'velocity-theme' ),
		'before_widget' => '<div id="%1$s" class="vt-widget %2$s">',
		'after_widget'  => '</div>',
		'before_title'  => '<h4 class="vt-widget-title">',
		'after_title'   => '</h4>',
	) );
	register_sidebar( array(
		'name'          => __( 'Blog Sidebar', 'velocity-theme' ),
		'id'            => 'blog-sidebar',
		'before_widget' => '<div id="%1$s" class="vt-widget %2$s">',
		'after_widget'  => '</div>',
		'before_title'  => '<h4 class="vt-widget-title">',
		'after_title'   => '</h4>',
	) );
}

/** Body class: düzen bilgisi (CSS için). */
add_filter( 'body_class', 'vt_body_class' );
function vt_body_class( $c ) {
	$c[] = 'vt-theme';
	if ( function_exists( 'is_woocommerce' ) && ( is_woocommerce() || is_cart() || is_checkout() || is_account_page() ) ) {
		$c[] = 'vt-woo';
	}
	return $c;
}

/** Elementor'un tam-genişlik/canvas şablonlarıyla uyum: tema sarmalayıcısı ekleme. */
add_filter( 'vt_use_wrapper', 'vt_wrapper_for_elementor' );
function vt_wrapper_for_elementor( $use ) {
	if ( function_exists( 'elementor_theme_do_location' ) ) {
		return $use;
	}
	return $use;
}
