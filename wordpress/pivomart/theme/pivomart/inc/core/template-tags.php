<?php
/**
 * Şablon yardımcıları.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Icons;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_icon( string $name, string $class = 'pm-ic', string $label = '' ): string {
	return Icons::svg( $name, $class, $label );
}

/** Logo: custom_logo → brand.logo → site adı. $mobile: telefon başlığı/çekmecesi — brand.logo_mobile varsa o. */
function pm_logo( string $class = 'pm-logo', bool $lazy = false, bool $mobile = false ): string {
	$mid = $mobile ? (int) Settings::get( 'brand.logo_mobile', 0 ) : 0;
	$id  = $mid ? $mid : (int) get_theme_mod( 'custom_logo' );
	if ( ! $id ) {
		$id = (int) Settings::get( 'brand.logo', 0 );
	}
	$name = get_bloginfo( 'name' );
	if ( $id ) {
		$w   = $mid ? (int) Settings::get( 'brand.logo_mobile_width', 140 ) : (int) Settings::get( 'brand.logo_width', 200 );
		$img = wp_get_attachment_image(
			$id,
			'medium',
			false,
			// Header'daki logo hemen ama normal öncelikle (en önemli görselle — banner — yarışmasın), tembel yükleme
			// eklentilerinden korunur; footer/menü çekmecesindeki kopyası tembel.
			$lazy ? array(
				'class'   => $class . '__img',
				'alt'     => $name,
				'loading' => 'lazy',
				'style'   => 'max-width:' . $w . 'px',
				'sizes'   => $w . 'px',
			) : pm_img_priority(
				array(
					'class' => $class . '__img',
					'alt'   => $name,
					'style' => 'max-width:' . $w . 'px',
					'sizes' => $w . 'px',
				)
			)
		);
		if ( $img ) {
			return '<a class="' . esc_attr( $class ) . '" href="' . esc_url( home_url( '/' ) ) . '" rel="home">' . $img . '</a>';
		}
	}
	return '<a class="' . esc_attr( $class ) . ' ' . esc_attr( $class ) . '--text" href="' . esc_url( home_url( '/' ) ) . '" rel="home">' . esc_html( $name ) . '</a>';
}

/** Basit menü listesi (tek seviye) — footer, topbar. */
function pm_menu_links( string $location, string $class = 'pm-links' ): string {
	$tree = \Pivomart\Menu::get( $location );
	if ( ! $tree ) {
		return '';
	}
	$out = '<ul class="' . esc_attr( $class ) . '">';
	foreach ( $tree as $n ) {
		$out .= '<li><a href="' . esc_url( $n['url'] ) . '">' . esc_html( $n['title'] ) . '</a></li>';
	}
	return $out . '</ul>';
}

function pm_menu_title( string $location ): string {
	$id = \Pivomart\Menu::menu_id( $location );
	$m  = $id ? wp_get_nav_menu_object( $id ) : null;
	return $m ? (string) $m->name : '';
}

/** Favoriler sayfası: Lider'de 'wishlist', Woodmart'tan gelen Türkçe sitelerde 'favoriler' — hangisi yayındaysa. */
function pm_wishlist_page(): ?WP_Post {
	static $page = false;
	if ( false === $page ) {
		$page = null;
		foreach ( (array) apply_filters( 'pm_wishlist_slugs', array( 'wishlist', 'favoriler', 'favorilerim' ) ) as $slug ) {
			$p = get_page_by_path( (string) $slug );
			if ( $p instanceof WP_Post && 'publish' === $p->post_status ) {
				$page = $p;
				break;
			}
		}
	}
	return $page;
}

/**
 * Görüş alanındaki önemli görsel (LCP adayı): hemen yüklenir, tembel yükleme eklentileri (LiteSpeed, WP Rocket,
 * a3, WP çekirdeği…) atlasın diye skip-lazy + data-no-lazy işaretlenir. $high: sayfanın en önemli tek görseli.
 */
function pm_img_priority( array $attr, bool $high = false ): array {
	$attr['loading']        = 'eager';
	$attr['fetchpriority']  = $high ? 'high' : 'auto';
	$attr['decoding']       = 'async';
	$attr['data-no-lazy']   = '1';
	$attr['data-skip-lazy'] = '1';
	$attr['class']          = trim( ( $attr['class'] ?? '' ) . ' skip-lazy' );
	return $attr;
}

/** Görselin kesin oranı (style aspect-ratio): tembel yükleme yer tutucusu yüklenince kutu kare olup kayma yapmasın. */
function pm_img_ratio_style( int $id ): string {
	$m = $id ? wp_get_attachment_metadata( $id ) : array();
	return ! empty( $m['width'] ) && ! empty( $m['height'] ) ? 'aspect-ratio:' . (int) $m['width'] . '/' . (int) $m['height'] : '';
}

/** Arşiv (kategori/mağaza/arama/liste) ana döngüsünde kaçıncı kart (1'den); başka yerde 0. */
function pm_archive_card_index(): int {
	global $wp_query;
	if ( ! $wp_query instanceof WP_Query || ! $wp_query->in_the_loop || ! $wp_query->is_main_query() || is_singular() ) {
		return 0;
	}
	return (int) $wp_query->current_post + 1;
}


/** Footer telif satırı (Footer stili → Telif satırı): {yil}, {unvan}, {site}; kaçışlı HTML. İmza bağlantısı ayrı. */
function pm_footer_copyright(): string {
	$tpl  = (string) Settings::get( 'footer.copyright', '© {yil} {unvan}' );
	$name = (string) ( Facts::get( 'unvan' ) ?: get_bloginfo( 'name' ) );
	$out  = esc_html( trim( strtr( $tpl, array( '{yil}' => wp_date( 'Y' ), '{unvan}' => $name, '{site}' => get_bloginfo( 'name' ) ) ) ) );
	$c    = (array) Settings::get( 'footer.credit', array() );
	if ( ! empty( $c['url'] ) && ! empty( $c['label'] ) ) {
		$out .= ( '' !== $out ? ' · ' : '' ) . '<a class="pm-credit" href="' . esc_url( (string) $c['url'] ) . '"' . ( ! empty( $c['new_tab'] ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html( (string) $c['label'] ) . '</a>';
	}
	return $out;
}

/** Ödeme yöntemleri görseli (Footer stili); yoksa ''. */
function pm_footer_payimg(): string {
	$id = (int) Settings::get( 'footer.pay_image', 0 );
	return $id ? (string) wp_get_attachment_image( $id, 'medium', false, array( 'class' => 'pm-payimg', 'loading' => 'lazy', 'decoding' => 'async', 'alt' => pm_txt( 'ftr_pay_aria' ) ) ) : '';
}
