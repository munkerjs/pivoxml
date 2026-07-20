<?php
/**
 * Klasik WooCommerce şablonlarını zorla.
 *
 * WooCommerce 8.3+ ürün/kategori/sepet/checkout için BLOK şablonlar sunar; blok şablonda bizim
 * klasik hook'larımız (adet-paketi widget'ı, Türk checkout alanları) ÇALIŞMAZ. Bu modül blok
 * şablonları klasik PHP şablonlara çevirir + sepet/checkout sayfalarını klasik shortcode yapar,
 * böylece hook'lar her yerde çalışır. Elementor Pro şablonları da klasik formu render ettiği için
 * uyumludur. Setting: force_classic (varsayılan açık).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Templates
 */
class VST_Templates {

	public function hooks() {
		add_filter( 'woocommerce_has_block_template', array( $this, 'maybe_force_classic' ), 20, 2 );
	}

	private function enabled() {
		$plugin = VST_Plugin::instance();
		if ( $plugin && $plugin->settings ) {
			$v = $plugin->settings->get( 'force_classic' );
			return null === $v ? true : (bool) $v;
		}
		return true;
	}

	/** WooCommerce blok şablon çözümünü ilgili şablonlarda kapat → klasik PHP şablon kullanılsın. */
	public function maybe_force_classic( $has_template, $template_name ) {
		if ( ! $this->enabled() ) {
			return $has_template;
		}
		$classic = array(
			'single-product',
			'archive-product',
			'taxonomy-product_cat',
			'taxonomy-product_tag',
			'product-search-results',
			'page-cart',
			'page-checkout',
			'cart',
			'checkout',
		);
		return in_array( $template_name, $classic, true ) ? false : $has_template;
	}

	/** Sepet/checkout SAYFALARINI klasik shortcode'a çevir (blok yerine) — klasik checkout alanları çalışsın. */
	public static function ensure_classic_pages() {
		if ( ! function_exists( 'wc_get_page_id' ) ) {
			return;
		}
		$map = array(
			'cart'     => '[woocommerce_cart]',
			'checkout' => '[woocommerce_checkout]',
		);
		foreach ( $map as $key => $shortcode ) {
			$page_id = wc_get_page_id( $key );
			if ( $page_id <= 0 ) {
				continue;
			}
			$page = get_post( $page_id );
			if ( ! $page ) {
				continue;
			}
			$content = (string) $page->post_content;
			if ( false !== strpos( $content, $shortcode ) ) {
				continue; // zaten klasik shortcode var
			}
			// Yalnız BLOK-tabanlı ya da BOŞ sepet/checkout sayfasını klasiğe çevir; özel içeriği (ör. elle
			// tasarlanmış checkout) KORU — aksi halde kullanıcının sayfası geri dönüşsüz silinirdi.
			$block    = 'cart' === $key ? 'wp:woocommerce/cart' : 'wp:woocommerce/checkout';
			$is_block = false !== strpos( $content, $block );
			$is_empty = '' === trim( $content );
			if ( $is_block || $is_empty ) {
				wp_update_post(
					array(
						'ID'           => $page_id,
						'post_content' => $shortcode,
					)
				);
			}
		}
	}
}
