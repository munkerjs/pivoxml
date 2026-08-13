<?php
/**
 * Özel "Velocity" mağaza header'ı — WoodMart tarzı: logo + geniş arama + hesap/favori/sepet ikonları
 * + turuncu "Tüm Kategoriler" mega-menü barı + birincil menü linkleri.
 *
 * Tema header'ının YERİNE geçer: wp_body_open ile en üste render edilir, temanın kendi header'ı CSS ile gizlenir
 * (tema-bağımsız; Astra internals'ına bağımlı değil). Marka rengi --vst-accent (VST_Settings brand_kit'ten).
 * Arama kutusu standart WooCommerce ürün aramasıdır (pivosearch vb. kendi eklentisiyle bağlanabilir).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Header
 */
class VST_Header {

	const OPTION = 'vst_header';

	public function hooks() {
		add_filter( 'body_class', array( $this, 'body_class' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ) );
		add_action( 'wp_body_open', array( $this, 'render' ), 5 );
	}

	/** @return array Varsayılanlarla birleşik header ayarları. */
	public function config() {
		$data = get_option( self::OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		return wp_parse_args(
			$data,
			array(
				'enabled'            => true,
				'sticky'             => true,
				'show_wishlist'      => true,
				'show_search'        => true,
				'cats_label'         => __( 'Tüm Kategoriler', 'velocity-storefront' ),
				'search_placeholder' => __( 'Ürünleri ara', 'velocity-storefront' ),
			)
		);
	}

	private function enabled() {
		// Velocity TEMASI aktifse sunum temanın işidir → eklenti header'ı render etmez (çift header olmasın).
		if ( function_exists( 'vt_header' ) ) {
			return false;
		}
		// Varsayılan olarak header/footer/sepet TEMANIN işidir; eklenti kendi chrome'unu yalnız
		// Görünüm sekmesinden açıkça açıldıysa basar (bkz. VST_Plugin::storefront_chrome_enabled).
		if ( ! VST_Plugin::storefront_chrome_enabled() ) {
			return false;
		}
		$c = $this->config();
		return ! empty( $c['enabled'] );
	}

	public function body_class( $classes ) {
		if ( $this->enabled() ) {
			$classes[] = 'vst-has-header';
		}
		return $classes;
	}

	public function enqueue() {
		if ( ! $this->enabled() ) {
			return;
		}
		wp_enqueue_style( 'vst-storefront', VST_URL . 'assets/storefront.css', array(), VST_VERSION );
		wp_enqueue_script( 'vst-storefront', VST_URL . 'assets/storefront.js', array( 'jquery' ), VST_VERSION, true );
		wp_localize_script(
			'vst-storefront',
			'VST_STORE',
			array(
				'cartUrl'     => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/sepet' ),
				'checkoutUrl' => function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : home_url( '/odeme' ),
				'i18n'        => array( 'cart' => __( 'Sepetim', 'velocity-storefront' ), 'empty' => __( 'Sepetiniz boş.', 'velocity-storefront' ) ),
			)
		);
	}

	/* ------------------------------------------------------------------ render */

	public function render() {
		if ( ! $this->enabled() || is_admin() ) {
			return;
		}
		$c        = $this->config();
		$wc       = class_exists( 'WooCommerce' );
		$sticky   = ! empty( $c['sticky'] ) ? ' vst-hdr--sticky' : '';
		$account  = $wc ? wc_get_page_permalink( 'myaccount' ) : home_url( '/hesabim' );

		echo '<header class="vst-hdr' . esc_attr( $sticky ) . '">';

		/* --- Üst satır: logo + arama + ikonlar --- */
		echo '<div class="vst-hdr-top"><div class="vst-hdr-wrap">';

		// Logo
		echo '<a class="vst-logo" href="' . esc_url( home_url( '/' ) ) . '">';
		if ( has_custom_logo() ) {
			$logo_id = get_theme_mod( 'custom_logo' );
			$img     = wp_get_attachment_image( $logo_id, 'medium', false, array( 'alt' => get_bloginfo( 'name' ) ) );
			echo wp_kses_post( $img );
		} else {
			echo '<span class="vst-logo-text">' . esc_html( get_bloginfo( 'name' ) ) . '</span>';
		}
		echo '</a>';

		// Arama (standart WooCommerce ürün araması; pivosearch vb. kendi eklentisiyle bağlanabilir).
		// Sihirbazdan kapatılabilir (show_search=false) → arama kutusu hiç basılmaz.
		if ( ! isset( $c['show_search'] ) || $c['show_search'] ) {
			echo '<form role="search" method="get" class="vst-search" action="' . esc_url( home_url( '/' ) ) . '">';
			echo '<input type="search" name="s" class="vst-search-input" placeholder="' . esc_attr( $c['search_placeholder'] ) . '" value="' . esc_attr( get_search_query() ) . '" autocomplete="off">';
			if ( $wc ) {
				echo '<input type="hidden" name="post_type" value="product">';
			}
			echo '<button type="submit" class="vst-search-btn" aria-label="' . esc_attr__( 'Ara', 'velocity-storefront' ) . '">' . $this->icon( 'search' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
			echo '</form>';
		}

		// İkonlar: hesap + favori + sepet
		echo '<div class="vst-hdr-icons">';
		echo '<a class="vst-ic" href="' . esc_url( $account ) . '" aria-label="' . esc_attr__( 'Hesabım', 'velocity-storefront' ) . '">' . $this->icon( 'user' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		if ( ! empty( $c['show_wishlist'] ) ) {
			$wl = $this->wishlist_url();
			echo '<a class="vst-ic" href="' . esc_url( $wl ) . '" aria-label="' . esc_attr__( 'Favorilerim', 'velocity-storefront' ) . '">' . $this->icon( 'heart' ) . '<span class="vst-ic-count vst-wl-count">0</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		if ( $wc ) {
			$count = WC()->cart ? WC()->cart->get_cart_contents_count() : 0;
			echo '<a class="vst-ic vst-cart-toggle" href="' . esc_url( wc_get_cart_url() ) . '" aria-label="' . esc_attr__( 'Sepetim', 'velocity-storefront' ) . '">' . $this->icon( 'cart' ) . '<span class="vst-ic-count vst-cart-count">' . esc_html( $count ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</div>'; // icons

		echo '</div></div>'; // wrap, top

		/* --- Alt satır: kategoriler + menü --- */
		echo '<div class="vst-hdr-nav"><div class="vst-hdr-wrap">';

		// "Tüm Kategoriler" mega-menü
		echo '<div class="vst-cats">';
		echo '<button type="button" class="vst-cats-btn">' . $this->icon( 'menu' ) . '<span>' . esc_html( $c['cats_label'] ) . '</span>' . $this->icon( 'chevron' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<div class="vst-cats-panel">' . $this->category_tree() . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '</div>';

		// Birincil menü (Görünüm > Menüler'de düzenlenebilir; yoksa sayfalara düşer)
		echo '<nav class="vst-nav">';
		if ( has_nav_menu( 'primary' ) ) {
			wp_nav_menu(
				array(
					'theme_location' => 'primary',
					'container'      => false,
					'menu_class'     => 'vst-nav-menu',
					'depth'          => 2,
					'fallback_cb'    => false,
				)
			);
		} else {
			echo $this->fallback_menu(); // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</nav>';

		// Mobil menü aç/kapa
		echo '<button type="button" class="vst-mobile-toggle" aria-label="' . esc_attr__( 'Menü', 'velocity-storefront' ) . '">' . $this->icon( 'menu' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput

		echo '</div></div>'; // wrap, nav
		echo '</header>';
	}

	/** Ürün kategorileri ağacı (2 seviye) — mega-menü içeriği. */
	private function category_tree() {
		if ( ! taxonomy_exists( 'product_cat' ) ) {
			return '<div class="vst-cats-empty">' . esc_html__( 'Kategori yok', 'velocity-storefront' ) . '</div>';
		}
		$parents = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => false, 'number' => 20 ) );
		if ( is_wp_error( $parents ) || empty( $parents ) ) {
			return '<div class="vst-cats-empty">' . esc_html__( 'Kategori yok', 'velocity-storefront' ) . '</div>';
		}
		$out = '<ul class="vst-cats-list">';
		foreach ( $parents as $p ) {
			$children = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => $p->term_id, 'hide_empty' => false, 'number' => 30 ) );
			$has_kids = ! is_wp_error( $children ) && ! empty( $children );
			$out     .= '<li class="vst-cat' . ( $has_kids ? ' has-children' : '' ) . '"><a href="' . esc_url( get_term_link( $p ) ) . '">' . esc_html( $p->name ) . ( $has_kids ? $this->icon( 'chevron-r' ) : '' ) . '</a>';
			if ( $has_kids ) {
				$out .= '<ul class="vst-subcats">';
				foreach ( $children as $ch ) {
					$out .= '<li><a href="' . esc_url( get_term_link( $ch ) ) . '">' . esc_html( $ch->name ) . '</a></li>';
				}
				$out .= '</ul>';
			}
			$out .= '</li>';
		}
		$out .= '</ul>';
		return $out;
	}

	/** primary menü atanmamışsa: katalog menüsü (Çok Satanlar / Yeni Ürünler / Fırsat Ürünleri) — dinamik sayfalar. */
	private function fallback_menu() {
		$shop  = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/magaza' );
		$items = array(
			__( 'Ana Sayfa', 'velocity-storefront' )       => home_url( '/' ),
			__( 'Çok Satanlar', 'velocity-storefront' )    => $this->page_or( 'cok-satanlar', $shop ),
			__( 'Yeni Ürünler', 'velocity-storefront' )    => $this->page_or( 'yeni-urunler', $shop ),
			__( 'Fırsat Ürünleri', 'velocity-storefront' ) => $this->page_or( 'firsat-urunleri', $shop ),
			__( 'Mağaza', 'velocity-storefront' )          => $shop,
		);
		$out = '<ul class="vst-nav-menu">';
		foreach ( $items as $label => $url ) {
			$out .= '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
		}
		$out .= '</ul>';
		return $out;
	}

	/** Sayfa slug'ı varsa onun linki, yoksa fallback URL. */
	private function page_or( $slug, $fallback ) {
		$p = get_page_by_path( $slug, OBJECT, 'page' );
		return $p ? get_permalink( $p ) : $fallback;
	}

	/** Bilinen wishlist eklentisi varsa onun sayfası, yoksa ana sayfa. */
	private function wishlist_url() {
		if ( defined( 'YITH_WCWL' ) && function_exists( 'YITH_WCWL' ) ) {
			$id = get_option( 'yith_wcwl_wishlist_page_id' );
			if ( $id ) {
				return get_permalink( $id );
			}
		}
		$p = get_page_by_path( 'favorilerim' );
		return $p ? get_permalink( $p ) : home_url( '/' );
	}

	/** Basit inline SVG ikon seti (font bağımlılığı yok). */
	private function icon( $name ) {
		$svg = array(
			'search'    => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4-4"/></svg>',
			'user'      => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
			'heart'     => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-4.5-9.5-9C1 9 2.5 5.5 6 5.5c2 0 3.2 1.2 4 2.3.8-1.1 2-2.3 4-2.3 3.5 0 5 3.5 3.5 6.5C19 16.5 12 21 12 21z"/></svg>',
			'cart'      => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.5 12.5a2 2 0 0 0 2 1.5h7.5a2 2 0 0 0 2-1.5L22 7H6"/></svg>',
			'menu'      => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
			'chevron'   => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>',
			'chevron-r' => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 6 6 6-6 6"/></svg>',
			'close'     => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>',
		);
		return isset( $svg[ $name ] ) ? $svg[ $name ] : '';
	}
}
