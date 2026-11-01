<?php
/**
 * Tema desteği, menü konumları, varlıklar, head temizliği.
 *
 * @package Pivomart
 */

use Pivomart\Assets;

defined( 'ABSPATH' ) || exit;

add_action(
	'after_setup_theme',
	static function () {
		add_theme_support( 'title-tag' );
		add_theme_support( 'post-thumbnails' );
		add_theme_support( 'html5', array( 'search-form', 'gallery', 'caption', 'style', 'script', 'navigation-widgets' ) );
		add_theme_support( 'custom-logo', array( 'flex-width' => true, 'flex-height' => true ) );
		add_theme_support( 'responsive-embeds' );
		add_post_type_support( 'page', 'excerpt' ); // Sayfa başlığının altındaki kısa açıklama.
		add_theme_support(
			'woocommerce',
			array(
				'thumbnail_image_width' => 420,
				'single_image_width'    => 900,
				'product_grid'          => array( 'default_columns' => 4, 'default_rows' => 6 ),
			)
		);
		register_nav_menus(
			array(
				'topbar'   => 'Üst şerit',
				'main'     => 'Ana menü',
				'cats'     => 'Tüm kategoriler',
				'mobile'   => 'Mobil menü',
				'footer_1' => 'Footer 1',
				'footer_2' => 'Footer 2',
				'footer_3' => 'Footer 3',
				'legal'    => 'Yasal bağlantılar',
			)
		);
	}
);

add_action( 'wp_enqueue_scripts', array( Assets::class, 'enqueue' ), 5 );
add_action( 'wp_head', array( Assets::class, 'preload' ), 1 );

// Kullanılmayan çekirdek varlıklar: emoji betiği, blok kütüphanesi (blok içerik yoksa), klasik tema stilleri.
remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
remove_action( 'wp_print_styles', 'print_emoji_styles' );
add_action(
	'wp_enqueue_scripts',
	static function () {
		if ( ! is_singular() || ! has_blocks( get_queried_object_id() ) ) {
			wp_dequeue_style( 'wp-block-library' );
			wp_dequeue_style( 'wp-block-library-theme' );
			wp_dequeue_style( 'global-styles' );
			wp_dequeue_style( 'classic-theme-styles' );
		}
	},
	100
);

add_filter(
	'body_class',
	static function ( $classes ) {
		$classes[] = 'pm';
		if ( \Pivomart\Settings::get( 'header.props.sticky' ) ) {
			$classes[] = 'pm-sticky-header';
		}
		return $classes;
	}
);

/** pm_partial=1: AJAX gezinmede yalnız içerik (header/footer bileşenleri basılmaz). */
function pm_is_partial(): bool {
	return isset( $_GET['pm_partial'] ) && '1' === $_GET['pm_partial']; // phpcs:ignore WordPress.Security.NonceVerification
}

/**
 * Tema içerik türlerinin (kampanya, popup, düzen) yetkileri: yazı yetkileri (edit_posts…) yerine tek bir mağaza/tema
 * yetkisine bağlanır — Yazar/Editör kampanya (sepet indirimi) ya da popup yayımlayamaz.
 */
function pm_cpt_caps( string $cap ): array {
	$keys = array( 'edit_posts', 'edit_others_posts', 'edit_published_posts', 'edit_private_posts', 'publish_posts', 'read_private_posts', 'delete_posts', 'delete_others_posts', 'delete_published_posts', 'delete_private_posts', 'create_posts' );
	return array_fill_keys( $keys, $cap );
}

/** İstek bu siteden mi geldi? (Origin, yoksa Referer host'u site host'una eşit olmalı.) */
function pm_same_origin(): bool {
	$site = wp_parse_url( home_url(), PHP_URL_HOST );
	$src  = $_SERVER['HTTP_ORIGIN'] ?? ( $_SERVER['HTTP_REFERER'] ?? '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$host = wp_parse_url( (string) $src, PHP_URL_HOST );
	return is_string( $host ) && '' !== $host && strtolower( $host ) === strtolower( (string) $site );
}

/**
 * Herkese açık sayaçlar (popup görüntülenme/tıklama, bildirim tıklaması) için: aynı IP aynı sayacı süre içinde bir kez
 * artırır — Origin/Referer başlığı taklit edilebildiği için sayaç şişirmeyi sınırlar.
 */
function pm_count_once( string $scope, int $ttl = 6 * HOUR_IN_SECONDS ): bool {
	$ip  = substr( preg_replace( '/[^0-9a-f:.]/i', '', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) ), 0, 45 ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$key = 'pm_c_' . md5( $scope . '|' . $ip );
	if ( get_transient( $key ) ) {
		return false;
	}
	set_transient( $key, 1, $ttl );
	return true;
}

// Favoriler sayfası kart varlıklarını kullanır.
add_filter(
	'pm_request_components',
	static function ( array $ids ) {
		if ( pm_wishlist_page() && is_page( pm_wishlist_page()->ID ) ) {
			$ids[] = 'product-card';
		}
		return $ids;
	}
);
