<?php
/**
 * Tema kurulumu: destekler, menü konumları, görsel boyutları, gereksiz çekirdek çıktılarının kapatılması.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'after_setup_theme',
	static function () {
		global $content_width;
		$content_width = 760; // phpcs:ignore WordPress.WP.GlobalVariablesOverride

		add_theme_support( 'title-tag' );
		add_theme_support( 'automatic-feed-links' );
		add_theme_support( 'post-thumbnails' );
		add_theme_support( 'responsive-embeds' );
		add_theme_support( 'custom-logo', array( 'height' => 80, 'width' => 320, 'flex-height' => true, 'flex-width' => true ) );
		add_theme_support( 'html5', array( 'search-form', 'gallery', 'caption', 'style', 'script', 'navigation-widgets', 'comment-form', 'comment-list' ) );
		// WooCommerce: tema kendi şablonlarını basar; Woo'nun galeri yakınlaştırma/kaydırıcı betikleri gerekmez.
		add_theme_support( 'woocommerce', array( 'thumbnail_image_width' => 480, 'single_image_width' => 900 ) );

		register_nav_menus(
			array(
				'primary' => 'Ana menü (header)',
				'footer'  => 'Alt menü (footer: yasal sayfalar)',
			)
		);
		add_image_size( 'pa-wide', 960, 540, true ); // blog kartı / öne çıkan yazı görseli (16:9)
	}
);

// Çekirdeğin her sayfaya eklediği emoji betiği/stili gereksiz (sistem emojileri yeterli) — hız.
remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
remove_action( 'wp_print_styles', 'print_emoji_styles' );
remove_action( 'wp_head', 'wp_generator' );

add_filter( 'excerpt_length', static fn() => 28, 20 );
add_filter( 'excerpt_more', static fn() => '…', 20 );

add_filter(
	'body_class',
	static function ( array $c ): array {
		$c[] = 'pa';
		return $c;
	}
);

/** Ürünlerde yorum/puan kapalı (güvenli mod: puan ve yorum gösterilmez). */
add_filter(
	'comments_open',
	static function ( $open, $post_id ) {
		return 'product' === get_post_type( $post_id ) ? false : $open;
	},
	20,
	2
);
