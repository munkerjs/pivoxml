<?php
/**
 * Pivomart Child — kendi PHP kodlarınızı bu dosyanın en altına ekleyin.
 *
 * Şablon değiştirmek için: Pivomart'taki dosyayı aynı klasör yoluyla buraya kopyalayın
 * (ör. pivomart/woocommerce/content-product.php → pivomart-child/woocommerce/content-product.php).
 * WordPress önce bu klasöre bakar. Tema güncellemelerinde değişiklikleriniz korunur.
 *
 * @package Pivomart_Child
 */

defined( 'ABSPATH' ) || exit;

/*
 * İlk etkinleştirmede ana temanın ayarlarını devral: menü konumları, logo, Ek CSS vb. WordPress'te temaya bağlı
 * saklanır ve alt temaya geçince boş gelir. Pivomart ayarları (Pivomart paneli) zaten ortaktır, kopyalanmaz.
 */
add_action(
	'after_switch_theme',
	static function () {
		$child  = get_stylesheet();
		$parent = get_template();
		if ( $child === $parent || get_option( 'pmc_mods_copied' ) ) {
			return;
		}
		$from = get_option( 'theme_mods_' . $parent );
		$to   = get_option( 'theme_mods_' . $child );
		if ( is_array( $from ) ) {
			// Alt temada daha önce ayarlanmış bir şey varsa o korunur; boş olanlar ana temadan gelir.
			update_option( 'theme_mods_' . $child, array_merge( $from, is_array( $to ) ? array_filter( $to, static fn( $v ) => false !== $v && '' !== $v && array() !== $v ) : array() ) );
		}
		// "Ek CSS" (Özelleştir) kaydı da temaya bağlıdır.
		$css = wp_get_custom_css_post( $parent );
		if ( $css && ! wp_get_custom_css_post( $child ) ) {
			wp_update_custom_css_post( $css->post_content, array( 'stylesheet' => $child ) );
		}
		update_option( 'pmc_mods_copied', 1, false );
	}
);

/* Bu temanın style.css'i yalnız içinde gerçekten CSS varsa yüklenir (boşken fazladan istek yapılmaz). */
add_action(
	'wp_enqueue_scripts',
	static function () {
		$file = get_stylesheet_directory() . '/style.css';
		$css  = (string) @file_get_contents( $file ); // phpcs:ignore WordPress.PHP.NoSilencedErrors, WordPress.WP.AlternativeFunctions
		if ( '' === trim( (string) preg_replace( '#/\*.*?\*/#s', '', $css ) ) ) {
			return;
		}
		wp_enqueue_style( 'pivomart-child', get_stylesheet_uri(), array(), (string) filemtime( $file ) );
	},
	100
);

/* ───── Kendi kodlarınız bu satırın altına ───── */
