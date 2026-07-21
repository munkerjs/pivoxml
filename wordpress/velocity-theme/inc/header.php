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
	$c   = vt_header_conf();
	$wc  = class_exists( 'WooCommerce' );
	$cls = 'vt-hdr' . ( ! empty( $c['sticky'] ) ? ' vt-hdr--sticky' : '' );

	echo '<header class="' . esc_attr( $cls ) . '">';
	vt_header_topbar( $c );
	vt_header_main( $c, $wc );
	vt_header_nav( $c );
	echo '</header>';
}

/* ------------------------------------------------------------------ topbar */
function vt_header_topbar( $c ) {
	$has_menu = has_nav_menu( 'topbar' );
	$text     = trim( (string) $c['topbar_text'] );
	$social   = vt_footer_conf()['social'];
	if ( empty( $c['topbar_enabled'] ) || ( ! $has_menu && '' === $text && empty( $social ) ) ) {
		return;
	}
	echo '<div class="vt-topbar"><div class="vt-wrap">';
	if ( '' !== $text ) {
		echo '<span class="vt-topbar-promo">' . esc_html( $text ) . '</span>';
	}
	if ( $has_menu ) {
		wp_nav_menu( array( 'theme_location' => 'topbar', 'container' => false, 'menu_class' => 'vt-topbar-menu', 'depth' => 1, 'fallback_cb' => false ) );
	}
	if ( ! empty( $social ) && is_array( $social ) ) {
		echo '<div class="vt-topbar-social">';
		foreach ( $social as $s ) {
			if ( empty( $s['url'] ) ) {
				continue;
			}
			echo '<a href="' . esc_url( $s['url'] ) . '" target="_blank" rel="noopener" aria-label="' . esc_attr( $s['type'] ?? '' ) . '">' . vt_icon( 'chevron-r' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</div>';
	}
	echo '</div></div>';
}

/* ------------------------------------------------------------------ ana satır */
function vt_header_main( $c, $wc ) {
	echo '<div class="vt-hdr-main"><div class="vt-wrap">';

	// Logo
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

	// Arama (kategori seçicili) — standart WooCommerce ürün araması
	echo '<form role="search" method="get" class="vt-search" action="' . esc_url( home_url( '/' ) ) . '">';
	echo '<input type="search" name="s" class="vt-search-input" placeholder="' . esc_attr( $c['search_placeholder'] ) . '" value="' . get_search_query() . '" autocomplete="off">';
	if ( $wc && taxonomy_exists( 'product_cat' ) ) {
		$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'parent' => 0, 'number' => 30 ) );
		if ( ! is_wp_error( $terms ) && $terms ) {
			echo '<select name="product_cat" class="vt-search-cat"><option value="">' . esc_html__( 'Tüm Kategoriler', 'velocity-theme' ) . '</option>';
			foreach ( $terms as $t ) {
				echo '<option value="' . esc_attr( $t->slug ) . '">' . esc_html( $t->name ) . '</option>';
			}
			echo '</select>';
		}
	}
	if ( $wc ) {
		echo '<input type="hidden" name="post_type" value="product">';
	}
	echo '<button type="submit" class="vt-search-btn" aria-label="' . esc_attr__( 'Ara', 'velocity-theme' ) . '">' . vt_icon( 'search' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</form>';

	// İkonlar
	echo '<div class="vt-hdr-icons">';
	$account = $wc ? wc_get_page_permalink( 'myaccount' ) : wp_login_url();
	echo '<a class="vt-ic vt-ic--account" href="' . esc_url( $account ) . '">' . vt_icon( 'user' ) . '<span class="vt-ic-label">' . esc_html( is_user_logged_in() ? __( 'Hesabım', 'velocity-theme' ) : __( 'Giriş Yap', 'velocity-theme' ) ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput

	// Favoriler yalnız GERÇEK bir hedef varsa (YITH sayfası veya /favorilerim) gösterilir; aksi halde
	// ana sayfaya giden, sayacı hep "0" kalan ölü bir ikon olurdu.
	$wishlist = vt_wishlist_url();
	if ( ! empty( $c['show_wishlist'] ) && $wishlist ) {
		echo '<a class="vt-ic" href="' . esc_url( $wishlist ) . '" aria-label="' . esc_attr__( 'Favorilerim', 'velocity-theme' ) . '">' . vt_icon( 'heart' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	if ( ! empty( $c['show_compare'] ) ) {
		echo '<a class="vt-ic" href="#" aria-label="' . esc_attr__( 'Karşılaştır', 'velocity-theme' ) . '">' . vt_icon( 'compare' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	if ( $wc ) {
		$count = WC()->cart ? WC()->cart->get_cart_contents_count() : 0;
		$total = WC()->cart ? WC()->cart->get_cart_subtotal() : '';
		echo '<a class="vt-ic vt-cart-toggle" href="' . esc_url( wc_get_cart_url() ) . '" aria-label="' . esc_attr__( 'Sepetim', 'velocity-theme' ) . '">';
		echo vt_icon( 'cart' ) . '<span class="vt-ic-count vt-cart-count">' . esc_html( $count ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<span class="vt-cart-total">' . wp_kses_post( $total ) . '</span></a>';
	}
	echo '</div>';

	echo '</div></div>';
}

/* ------------------------------------------------------------------ kategori + menü barı */
function vt_header_nav( $c ) {
	echo '<div class="vt-hdr-nav"><div class="vt-wrap">';

	echo '<div class="vt-cats">';
	echo '<button type="button" class="vt-cats-btn">' . vt_icon( 'menu' ) . '<span>' . esc_html( $c['cats_label'] ) . '</span>' . vt_icon( 'chevron' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<div class="vt-cats-panel">' . vt_category_tree() . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</div>';

	echo '<nav class="vt-nav">';
	if ( has_nav_menu( 'primary' ) ) {
		wp_nav_menu( array( 'theme_location' => 'primary', 'container' => false, 'menu_class' => 'vt-nav-menu', 'depth' => 2, 'fallback_cb' => false ) );
	} else {
		echo vt_fallback_menu(); // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</nav>';

	echo '<button type="button" class="vt-mobile-toggle" aria-label="' . esc_attr__( 'Menü', 'velocity-theme' ) . '">' . vt_icon( 'menu' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</div></div>';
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
		return '<div class="vt-cats-empty">' . esc_html__( 'Kategori yok', 'velocity-theme' ) . '</div>';
	}
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) );
	if ( is_wp_error( $terms ) || ! $terms ) {
		return '<div class="vt-cats-empty">' . esc_html__( 'Kategori yok', 'velocity-theme' ) . '</div>';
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
		return '<div class="vt-cats-empty">' . esc_html__( 'Kategori yok', 'velocity-theme' ) . '</div>';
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
		__( 'Ana Sayfa', 'velocity-theme' )       => home_url( '/' ),
		__( 'Çok Satanlar', 'velocity-theme' )    => $pg( 'cok-satanlar', $shop ),
		__( 'Yeni Ürünler', 'velocity-theme' )    => $pg( 'yeni-urunler', $shop ),
		__( 'Fırsat Ürünleri', 'velocity-theme' ) => $pg( 'firsat-urunleri', $shop ),
		__( 'Mağaza', 'velocity-theme' )          => $shop,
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
