<?php
/**
 * PivoAffiliate — Pivomart alt teması (affiliate mağaza).
 * Ebeveyn Pivomart'tan miras: header/footer, vitrinler, arşiv, SEO, ayar paneli. Burada yalnız affiliate'e özgü parçalar:
 * ürün detayı (woocommerce/content-single-product.php + parts/), kart butonu, sepetsiz yapı, ortaklık açıklaması, dil.
 * Ürün verisi PivoXML'in yazdığı `_pa_*` metalarından okunur (sözleşme: docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

define( 'PA_VERSION', '0.1.2' );
define( 'PA_DIR', __DIR__ );
define( 'PA_URI', get_stylesheet_directory_uri() );

// Alt tema functions.php'si ebeveynden ÖNCE yüklenir: Pivomart sınıfları (Settings…) yalnız kancaların içinde kullanılır.
foreach ( array( 'data', 'i18n', 'settings', 'shop', 'links', 'schema', 'assets', 'single' ) as $pa_file ) {
	require_once PA_DIR . '/inc/' . $pa_file . '.php';
}

/* Ebeveyn tema yoksa yöneticiyi uyar (WordPress alt temayı yine de etkin tutar ama site boş görünür). */
add_action(
	'admin_notices',
	static function () {
		if ( ! defined( 'PM_VERSION' ) && current_user_can( 'switch_themes' ) ) {
			echo '<div class="notice notice-error"><p>' . esc_html__( 'PivoAffiliate requires the Pivomart theme to be installed.', 'pivoaffiliate' ) . '</p></div>';
		}
	}
);

/*
 * İlk etkinleştirmede ana temanın tema ayarlarını devral (menü konumları, logo, Ek CSS temaya bağlı saklanır).
 * Pivomart ayarları (Pivomart paneli) zaten ortaktır.
 */
add_action(
	'after_switch_theme',
	static function () {
		$child  = get_stylesheet();
		$parent = get_template();
		if ( $child === $parent || get_option( 'pa_mods_copied' ) ) {
			return;
		}
		$from = get_option( 'theme_mods_' . $parent );
		$to   = get_option( 'theme_mods_' . $child );
		if ( is_array( $from ) ) {
			update_option( 'theme_mods_' . $child, array_merge( $from, is_array( $to ) ? array_filter( $to, static fn( $v ) => false !== $v && '' !== $v && array() !== $v ) : array() ) );
		}
		$css = wp_get_custom_css_post( $parent );
		if ( $css && ! wp_get_custom_css_post( $child ) ) {
			wp_update_custom_css_post( $css->post_content, array( 'stylesheet' => $child ) );
		}
		update_option( 'pa_mods_copied', 1, false );
	}
);
