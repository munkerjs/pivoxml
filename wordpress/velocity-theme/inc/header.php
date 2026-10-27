<?php
/**
 * Header render — WoodMart tarzı: topbar + (logo | kategori-seçicili arama | hesap/favori/sepet) + kategori mega-menü barı.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function vt_header() {
	// Theme Builder (opt-in): eklenti bir header ŞABLONU atadıysa onu bas, varsayılanı atla. Atanmazsa
	// filtre '' döner → aşağıdaki varsayılan header render edilir (hiçbir şey değişmez, güvenli geri-düşüş).
	$vt_custom_header = apply_filters( 'velocity_custom_header', '' );
	if ( is_string( $vt_custom_header ) && '' !== trim( $vt_custom_header ) ) {
		echo $vt_custom_header; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor şablon çıktısı (site kendi içeriği)
		return;
	}
	$c   = vt_header_conf();
	$wc  = class_exists( 'WooCommerce' );
	$cls = 'vt-hdr' . ( ! empty( $c['sticky'] ) ? ' vt-hdr--sticky' : '' );

	echo '<header class="' . esc_attr( $cls ) . '">';
	vt_header_topbar( $c );
	vt_header_main( $c, $wc );
	vt_header_nav( $c );
	echo '</header>';
}

/**
 * Mobil sol offcanvas menü (WoodMart mantığı): burger → soldan kayar; 2 sekme — Kategoriler
 * (mega-menü ağacı) + Sayfalar (birincil menü). wp_footer'da basılır; masaüstünde CSS ile gizli.
 */
add_action( 'wp_footer', 'vt_mobile_menu' );
function vt_mobile_menu() {
	if ( is_admin() ) {
		return;
	}
	// Perde görünürlüğü CSS'te body.vt-mmenu-open ile yönetilir — `hidden` KULLANILMAZ (aksi halde
	// [hidden]{display:none} yüzünden karartma hiç görünmez + dışarı-tıklayarak-kapatma ölü kalırdı;
	// sepet perdesindeki aynı tuzak). Bkz. vt-cart-overlay.
	echo '<div class="vt-mmenu-overlay"></div>';
	echo '<aside class="vt-mmenu" role="dialog" aria-modal="true" aria-hidden="true" aria-label="' . esc_attr__( 'Menu', 'velocity-theme' ) . '">';
	echo '<div class="vt-mmenu-head"><span>' . esc_html__( 'Menu', 'velocity-theme' ) . '</span>';
	echo '<button type="button" class="vt-mmenu-close" aria-label="' . esc_attr__( 'Close', 'velocity-theme' ) . '">' . vt_icon( 'close' ) . '</button></div>'; // phpcs:ignore WordPress.Security.EscapeOutput

	echo '<div class="vt-mmenu-tabs" role="tablist">';
	echo '<button type="button" class="vt-mmenu-tab is-active" data-tab="cats" role="tab" id="vt-mtab-cats" aria-selected="true" aria-controls="vt-mpanel-cats">' . esc_html__( 'Categories', 'velocity-theme' ) . '</button>';
	echo '<button type="button" class="vt-mmenu-tab" data-tab="pages" role="tab" id="vt-mtab-pages" aria-selected="false" aria-controls="vt-mpanel-pages">' . esc_html__( 'Pages', 'velocity-theme' ) . '</button>';
	echo '</div>';

	// Kategoriler sekmesi — mega-menü ağacı (categories menüsü ya da ürün kategorileri).
	echo '<div class="vt-mmenu-panel vt-mmenu-cats" data-panel="cats" role="tabpanel" id="vt-mpanel-cats" aria-labelledby="vt-mtab-cats">';
	if ( has_nav_menu( 'categories' ) ) {
		wp_nav_menu( array( 'theme_location' => 'categories', 'container' => false, 'menu_class' => 'vt-mmenu-list', 'depth' => 2, 'fallback_cb' => false ) );
	} else {
		echo vt_category_tree(); // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';

	// Sayfalar sekmesi — birincil menü (yoksa katalog yedeği).
	echo '<div class="vt-mmenu-panel vt-mmenu-pages" data-panel="pages" role="tabpanel" id="vt-mpanel-pages" aria-labelledby="vt-mtab-pages" hidden>';
	if ( has_nav_menu( 'primary' ) ) {
		wp_nav_menu( array( 'theme_location' => 'primary', 'container' => false, 'menu_class' => 'vt-mmenu-list', 'depth' => 2, 'fallback_cb' => false ) );
	} else {
		echo vt_fallback_menu(); // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';

	echo '</aside>';
}

/* ------------------------------------------------------------------ topbar */

/**
 * Üst şerit: SOLDA hizmet linkleri, SAĞDA sözleşme/politika linkleri.
 * Menü atanmadıysa kurucunun ürettiği sayfa slug'larından yedek liste basılır (boş görünmesin).
 */
function vt_header_topbar( $c ) {
	if ( empty( $c['topbar_enabled'] ) ) {
		return;
	}
	$text = trim( (string) $c['topbar_text'] );

	echo '<div class="vt-topbar"><div class="vt-wrap">';

	echo '<div class="vt-topbar-side vt-topbar-left">';
	if ( '' !== $text ) {
		echo '<span class="vt-topbar-promo">' . esc_html( $text ) . '</span>';
	}
	if ( has_nav_menu( 'topbar' ) ) {
		wp_nav_menu( array( 'theme_location' => 'topbar', 'container' => false, 'menu_class' => 'vt-topbar-menu', 'depth' => 1, 'fallback_cb' => false ) );
	} else {
		vt_topbar_fallback( array(
			__( 'Order Tracking', 'velocity-theme' ) => 'siparis-takip',
			__( 'About Us', 'velocity-theme' )       => 'hakkimizda',
			__( 'Contact', 'velocity-theme' )        => 'iletisim',
		) );
	}
	echo '</div>';

	echo '<div class="vt-topbar-side vt-topbar-right">';
	if ( has_nav_menu( 'topbar_right' ) ) {
		wp_nav_menu( array( 'theme_location' => 'topbar_right', 'container' => false, 'menu_class' => 'vt-topbar-menu', 'depth' => 1, 'fallback_cb' => false ) );
	} else {
		vt_topbar_fallback( array(
			__( 'Cancellation & Refund', 'velocity-theme' ) => 'iade-ve-iptal-kosullari',
			__( 'Payment & Delivery', 'velocity-theme' )    => 'odeme-ve-teslimat',
			__( 'Cookie Policy', 'velocity-theme' )         => 'cerez-politikasi',
		) );
	}
	$social = vt_footer_conf()['social'];
	if ( ! empty( $social ) && is_array( $social ) ) {
		echo '<div class="vt-topbar-social">';
		foreach ( $social as $sc ) {
			if ( empty( $sc['url'] ) ) {
				continue;
			}
			$sctype = ! empty( $sc['type'] ) ? strtolower( (string) $sc['type'] ) : '';
			$scicon = $sctype ? vt_icon( $sctype ) : '';
			if ( '' === $scicon ) { $scicon = vt_icon( 'chevron-r' ); } // bilinmeyen tip → nötr
			$sclabel = $sctype ? sprintf( __( 'Bizi %s hesabımızda takip edin', 'velocity-theme' ), ucfirst( $sctype ) ) : __( 'Sosyal medya', 'velocity-theme' );
			echo '<a href="' . esc_url( $sc['url'] ) . '" target="_blank" rel="noopener" aria-label="' . esc_attr( $sclabel ) . '">' . $scicon . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</div>';
	}
	echo '</div>';

	echo '</div></div>';
}

/**
 * Hesap ikonunun altına açılan menü — WooCommerce'in KENDİ hesap sekmelerinden beslenir
 * (`woocommerce_account_menu_items`), böylece eklentilerin eklediği sekmeler de görünür.
 * Girişsiz kullanıcıya giriş/kayıt bağlantısı gösterilir.
 */
function vt_account_dropdown( $wc, $account_url ) {
	echo '<div class="vt-acc-menu" aria-label="' . esc_attr__( 'Account menu', 'velocity-theme' ) . '">';
	if ( ! is_user_logged_in() ) {
		echo '<a href="' . esc_url( $account_url ) . '">' . esc_html__( 'Sign In', 'velocity-theme' ) . '</a>';
		if ( 'yes' === get_option( 'woocommerce_enable_myaccount_registration' ) ) {
			echo '<a href="' . esc_url( $account_url ) . '">' . esc_html__( 'Create Account', 'velocity-theme' ) . '</a>';
		}
		echo '</div>';
		return;
	}
	$items = array();
	if ( $wc && function_exists( 'wc_get_account_menu_items' ) ) {
		$items = wc_get_account_menu_items();
	}
	if ( ! $items ) {
		$items = array( 'dashboard' => __( 'My Account', 'velocity-theme' ), 'customer-logout' => __( 'Log out', 'velocity-theme' ) );
	}
	foreach ( $items as $endpoint => $label ) {
		if ( 'customer-logout' === $endpoint ) {
			// WooCommerce yokken de çıkış çalışsın (aksi halde hesap sayfasına giden ölü bağlantı).
			$url = ( $wc && function_exists( 'wc_logout_url' ) ) ? wc_logout_url() : wp_logout_url();
		} else {
			$url = ( $wc && function_exists( 'wc_get_account_endpoint_url' ) ) ? wc_get_account_endpoint_url( $endpoint ) : $account_url;
		}
		echo '<a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a>';
	}
	echo '</div>';
}

/** Menü atanmamışken: yalnız GERÇEKTEN var olan sayfaları listele (ölü link basma). */
function vt_topbar_fallback( $items ) {
	$out = '';
	foreach ( $items as $label => $slug ) {
		$page = get_page_by_path( $slug, OBJECT, 'page' );
		// get_page_by_path post_status'e BAKMAZ → taslak/özel sayfayı da döndürür; yalnız yayınlanmışa
		// link basıyoruz, yoksa ziyaretçi 404 alırdı.
		if ( ! $page || 'publish' !== $page->post_status ) {
			continue;
		}
		$out .= '<li><a href="' . esc_url( get_permalink( $page ) ) . '">' . esc_html( $label ) . '</a></li>';
	}
	if ( '' !== $out ) {
		echo '<ul class="vt-topbar-menu">' . $out . '</ul>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}

/* ------------------------------------------------------------------ ana satır */
function vt_header_main( $c, $wc ) {
	echo '<div class="vt-hdr-main"><div class="vt-wrap">';

	// Mobil burger (yalnız mobilde görünür — CSS). Nav barındaki burger mobilde gizlenir.
	vt_header_burger( 'vt-mobile-toggle--main' );
	vt_header_logo();
	vt_header_search( $c, $wc );
	vt_header_icons( $c, $wc );

	echo '</div></div>';
}

/*
 * Header PARÇALARI — varsayılan header ve eklentinin "Header Öğesi" Elementor widget'ı (Theme Builder özel header)
 * AYNI fonksiyonları çağırır → özel header'da da sepet/favori/karşılaştır/hesap/arama/burger aynı sınıflarla
 * basılır; drawer'lar (wp_footer), sayaç fragment'ları ve canlı arama ek ayarsız çalışır.
 */

/** Mobil menü (offcanvas) butonu. */
function vt_header_burger( $extra_class = '' ) {
	echo '<button type="button" class="vt-mobile-toggle' . ( $extra_class ? ' ' . esc_attr( $extra_class ) : '' ) . '" aria-label="' . esc_attr__( 'Menu', 'velocity-theme' ) . '">' . vt_icon( 'menu' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

/** Logo (yoksa site adı). */
function vt_header_logo() {
	echo '<a class="vt-logo" href="' . esc_url( home_url( '/' ) ) . '">';
	$logo_id  = (int) get_theme_mod( 'custom_logo' );
	// has_custom_logo() yalnız theme_mod'un dolu olmasına bakar; ek görsel/medya kontrolü şart,
	// yoksa medyadan silinmiş logoda boş bir <a> kalır ve site adı yedeği devreye girmez.
	$logo_img = ( $logo_id && wp_attachment_is_image( $logo_id ) )
		? wp_get_attachment_image( $logo_id, 'medium', false, array( 'alt' => get_bloginfo( 'name' ) ) )
		: '';
	if ( '' !== $logo_img ) {
		echo wp_kses_post( $logo_img );
	} else {
		echo '<span class="vt-logo-text">' . esc_html( get_bloginfo( 'name' ) ) . '</span>';
	}
	echo '</a>';
}

/** Ürün arama kutusu — yazdıkça canlı sonuç (theme.js `vtLiveSearch`, REST velocity-theme/v1/search). */
function vt_header_search( $c = null, $wc = null ) {
	$c  = is_array( $c ) ? $c : vt_header_conf();
	$wc = null === $wc ? class_exists( 'WooCommerce' ) : $wc;
	echo '<form role="search" method="get" class="vt-search" action="' . esc_url( home_url( '/' ) ) . '">';
	echo '<input type="search" name="s" class="vt-search-input" placeholder="' . esc_attr( $c['search_placeholder'] ) . '" aria-label="' . esc_attr( $c['search_placeholder'] ) . '" value="' . get_search_query() . '" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false">';
	// Kategori seçici bilinçli olarak YOK: arama yalnız ürünlerde yapılır (sade kutu).
	if ( $wc ) {
		echo '<input type="hidden" name="post_type" value="product">';
	}
	echo '<button type="submit" class="vt-search-btn" aria-label="' . esc_attr__( 'Search', 'velocity-theme' ) . '">' . vt_icon( 'search' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</form>';
}

/**
 * Hesap / favori / karşılaştır / sepet ikonları.
 *
 * @param array $opts show_account|show_wishlist|show_compare|show_cart|show_total|show_labels (bool) — boşsa header ayarı.
 */
function vt_header_icons( $c = null, $wc = null, $opts = array() ) {
	$c  = is_array( $c ) ? $c : vt_header_conf();
	$wc = null === $wc ? class_exists( 'WooCommerce' ) : $wc;
	$o  = wp_parse_args( $opts, array(
		'show_account'  => true,
		'show_wishlist' => ! empty( $c['show_wishlist'] ),
		'show_compare'  => ! empty( $c['show_compare'] ),
		'show_cart'     => true,
		'show_total'    => true,
		'show_labels'   => true,
	) );
	echo '<div class="vt-hdr-icons' . ( $o['show_labels'] ? '' : ' vt-hdr-icons--nolabel' ) . '">';
	if ( $o['show_account'] ) {
		$account = $wc ? wc_get_page_permalink( 'myaccount' ) : wp_login_url();
		echo '<div class="vt-acc">';
		echo '<a class="vt-ic vt-ic--account" href="' . esc_url( $account ) . '">' . vt_icon( 'user' ) . '<span class="vt-ic-label">' . esc_html( is_user_logged_in() ? __( 'My Account', 'velocity-theme' ) : __( 'Sign In', 'velocity-theme' ) ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		vt_account_dropdown( $wc, $account );
		echo '</div>';
	}

	// Favoriler — sağdan offcanvas açar (tema-içi liste; girişli kullanıcıda hesaba da yazılır).
	// Hesabım ile Sepetim arasında; sayaç JS ile doldurulur (boşken CSS gizler).
	if ( $o['show_wishlist'] ) {
		echo '<button type="button" class="vt-ic vt-wishlist-toggle" aria-label="' . esc_attr__( 'My Wishlist', 'velocity-theme' ) . '">' . vt_icon( 'heart' ) . '<span class="vt-ic-count vt-wish-count"></span></button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	if ( $o['show_compare'] && vt_compare_enabled() ) {
		echo '<button type="button" class="vt-ic vt-compare-toggle" aria-label="' . esc_attr__( 'Compare', 'velocity-theme' ) . '">' . vt_icon( 'compare' ) . '<span class="vt-ic-count vt-compare-count"></span></button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	if ( $wc && $o['show_cart'] ) {
		$count = WC()->cart ? WC()->cart->get_cart_contents_count() : 0;
		$total = WC()->cart ? WC()->cart->get_cart_subtotal() : '';
		echo '<a class="vt-ic vt-cart-toggle" href="' . esc_url( wc_get_cart_url() ) . '" aria-label="' . esc_attr__( 'My Cart', 'velocity-theme' ) . '">';
		echo vt_icon( 'cart' ) . '<span class="vt-ic-count vt-cart-count">' . esc_html( $count ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		if ( $o['show_total'] ) {
			echo '<span class="vt-cart-total">' . wp_kses_post( $total ) . '</span>';
		}
		echo '</a>';
	}
	echo '</div>';
}

/* ------------------------------------------------------------------ kategori + menü barı */
function vt_header_nav( $c ) {
	echo '<div class="vt-hdr-nav"><div class="vt-wrap">';
	vt_header_cats( $c );
	vt_header_menu();
	vt_header_burger();
	echo '</div></div>';
}

/** "Tüm Kategoriler" mega-menü butonu + paneli. */
function vt_header_cats( $c = null ) {
	$c = is_array( $c ) ? $c : vt_header_conf();
	echo '<div class="vt-cats">';
	echo '<button type="button" class="vt-cats-btn" aria-haspopup="true" aria-expanded="false">' . vt_icon( 'menu' ) . '<span>' . esc_html( $c['cats_label'] ) . '</span>' . vt_icon( 'chevron' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<div class="vt-cats-panel">';
	// "Kategoriler" menüsü atanmışsa ONU kullan (satıcı sırayı/başlıkları WP'den yönetebilsin);
	// atanmamışsa ürün kategorilerinden otomatik ağaç.
	if ( has_nav_menu( 'categories' ) ) {
		wp_nav_menu( array(
			'theme_location' => 'categories',
			'container'      => false,
			'menu_class'     => 'vt-cats-list',
			'depth'          => 2,
			'fallback_cb'    => false,
			'walker'         => new VT_Cats_Walker(),
		) );
	} else {
		echo vt_category_tree(); // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';
	echo '</div>';
}

/** Birincil menü (yoksa katalog yedeği). */
function vt_header_menu() {
	echo '<nav class="vt-nav">';
	if ( has_nav_menu( 'primary' ) ) {
		wp_nav_menu( array( 'theme_location' => 'primary', 'container' => false, 'menu_class' => 'vt-nav-menu', 'depth' => 2, 'fallback_cb' => false ) );
	} else {
		echo vt_fallback_menu(); // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</nav>';
}


/**
 * Mega-menü walker: WP menüsünü, otomatik kategori ağacıyla AYNI markup'a (vt-cat / vt-subcats)
 * dönüştürür → menü ister elle kurulsun ister otomatik üretilsin, görünüm birebir aynı kalır.
 */
class VT_Cats_Walker extends Walker_Nav_Menu {
	public function start_lvl( &$output, $depth = 0, $args = null ) {
		$output .= '<ul class="vt-subcats">';
	}
	public function end_lvl( &$output, $depth = 0, $args = null ) {
		$output .= '</ul>';
	}
	public function start_el( &$output, $item, $depth = 0, $args = null, $id = 0 ) {
		$has_children = in_array( 'menu-item-has-children', (array) $item->classes, true );
		$cls          = 0 === $depth ? 'vt-cat' . ( $has_children ? ' has-children' : '' ) : '';
		$output      .= '<li' . ( $cls ? ' class="' . esc_attr( $cls ) . '"' : '' ) . '>';
		$output      .= '<a href="' . esc_url( $item->url ) . '">' . esc_html( $item->title );
		if ( 0 === $depth && $has_children ) {
			$output .= vt_icon( 'chevron-r' );
		}
		$output .= '</a>';
	}
	public function end_el( &$output, $item, $depth = 0, $args = null ) {
		$output .= '</li>';
	}
}

/**
 * Ürün kategorileri (2 seviye) — mega-menü içeriği.
 *
 * TEK sorgu: önceden her üst kategori için ayrı get_terms çalışıyordu (21 taksonomi sorgusuna
 * kadar) ve mega-menü HER sayfada render edildiği için sepet/ödeme dahil her istekte TTFB'yi
 * artırıyordu. Artık tüm terimler bir kerede çekilip PHP'de parent'a göre gruplanıyor.
 */
function vt_category_tree() {
	if ( ! taxonomy_exists( 'product_cat' ) ) {
		return '<div class="vt-cats-empty">' . esc_html__( 'No categories', 'velocity-theme' ) . '</div>';
	}
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) );
	if ( is_wp_error( $terms ) || ! $terms ) {
		return '<div class="vt-cats-empty">' . esc_html__( 'No categories', 'velocity-theme' ) . '</div>';
	}

	$parents = array();
	$kids    = array(); // parent_id => terim[]
	foreach ( $terms as $t ) {
		if ( 0 === (int) $t->parent ) {
			$parents[] = $t;
		} else {
			$kids[ (int) $t->parent ][] = $t;
		}
	}
	$parents = array_slice( $parents, 0, 20 );
	if ( ! $parents ) {
		return '<div class="vt-cats-empty">' . esc_html__( 'No categories', 'velocity-theme' ) . '</div>';
	}

	$out = '<ul class="vt-cats-list">';
	foreach ( $parents as $p ) {
		$sub = isset( $kids[ (int) $p->term_id ] ) ? array_slice( $kids[ (int) $p->term_id ], 0, 30 ) : array();
		$has = ! empty( $sub );
		$out .= '<li class="vt-cat' . ( $has ? ' has-children' : '' ) . '"><a href="' . esc_url( get_term_link( $p ) ) . '">' . esc_html( $p->name ) . ( $has ? vt_icon( 'chevron-r' ) : '' ) . '</a>';
		if ( $has ) {
			$out .= '<ul class="vt-subcats">';
			foreach ( $sub as $k ) {
				$out .= '<li><a href="' . esc_url( get_term_link( $k ) ) . '">' . esc_html( $k->name ) . '</a></li>';
			}
			$out .= '</ul>';
		}
		$out .= '</li>';
	}
	return $out . '</ul>';
}

/** primary menü atanmamışsa katalog menüsü. */
function vt_fallback_menu() {
	$shop  = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/magaza' );
	$pg    = static function ( $slug, $fb ) {
		$p = get_page_by_path( $slug, OBJECT, 'page' );
		return $p ? get_permalink( $p ) : $fb;
	};
	$items = array(
		__( 'Home', 'velocity-theme' )         => home_url( '/' ),
		__( 'Best Sellers', 'velocity-theme' ) => $pg( 'cok-satanlar', $shop ),
		__( 'New Arrivals', 'velocity-theme' ) => $pg( 'yeni-urunler', $shop ),
		__( 'Deals', 'velocity-theme' )        => $pg( 'firsat-urunleri', $shop ),
		__( 'Shop', 'velocity-theme' )         => $shop,
	);
	$out = '<ul class="vt-nav-menu">';
	foreach ( $items as $label => $url ) {
		$out .= '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
	}
	return $out . '</ul>';
}

function vt_wishlist_url() {
	if ( defined( 'YITH_WCWL' ) ) {
		$id = get_option( 'yith_wcwl_wishlist_page_id' );
		if ( $id ) {
			return get_permalink( $id );
		}
	}
	$p = get_page_by_path( 'favorilerim' );
	return $p ? get_permalink( $p ) : ''; // hedef yok → header ikonu hiç basılmaz
}
