<?php
/**
 * Şablon yardımcıları.
 *
 * @package Pivomart
 */

use Pivomart\Icons;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_icon( string $name, string $class = 'pm-ic', string $label = '' ): string {
	return Icons::svg( $name, $class, $label );
}

/** Logo: custom_logo → brand.logo → site adı. */
function pm_logo( string $class = 'pm-logo' ): string {
	$id = (int) get_theme_mod( 'custom_logo' );
	if ( ! $id ) {
		$id = (int) Settings::get( 'brand.logo', 0 );
	}
	$name = get_bloginfo( 'name' );
	if ( $id ) {
		$w   = (int) Settings::get( 'brand.logo_width', 200 );
		$img = wp_get_attachment_image(
			$id,
			'medium',
			false,
			array(
				'class'         => $class . '__img',
				'alt'           => $name,
				'loading'       => 'eager',
				'fetchpriority' => 'high',
				'style'         => 'max-width:' . $w . 'px',
				'sizes'         => $w . 'px',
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
