<?php
/**
 * PivoXML (velocity-storefront) uyumu.
 * Eklenti Woodmart/velocity-theme'e göre ayrışan yerlerde tema tarafında eşdeğer kancaları sağlar; eklentiye dokunmaz.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

/**
 * Merchant uyumu (spec 7A): tükenmiş üründe "X iş günü içinde kargoda" tahmini gösterilmez.
 * PivoXML tahmini teslimatı öncelik 25'te basar; ürün stokta değilse o istekte kancayı kaldırırız.
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		global $product;
		if ( ! $product instanceof WC_Product || $product->is_in_stock() || ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$plugin = VST_Plugin::instance();
		if ( isset( $plugin->delivery ) && is_object( $plugin->delivery ) ) {
			remove_action( 'woocommerce_single_product_summary', array( $plugin->delivery, 'auto_render' ), 25 );
		}
	},
	24
);

/**
 * Yetkili Satıcı kartı (PivoXML, marka bazlı): eklentinin 36. sıradaki konumu yerine fiyat/ödeme bilgisinin hemen
 * altında (15) gösterilir — satın alma kararından önce görülsün. Kart yine eklentinin kendi kuralıyla üretilir
 * (belgesi olmayan markada ve muadil üründe gösterilmez — Merchant).
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		if ( ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$seller = VST_Plugin::instance()->authorized_seller ?? null;
		if ( ! is_object( $seller ) || ! method_exists( $seller, 'auto_render' ) || 36 !== has_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ) ) ) {
			return;
		}
		remove_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ), 36 );
		// auto_render eklentinin "otomatik göster" ayarına da uyar.
		add_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ), 15 );
	},
	1
);

/**
 * Tek kaynak: satıcı kimliği PivoXML ayarında (vst_settings['seller']) tutuluyorsa, temanın Mağaza bilgilerinde
 * BOŞ bırakılan ünvan/adres/telefon/e-posta/MERSİS/vergi oradan alınır (sözleşmeler ve site aynı bilgiyi gösterir).
 * Temada doldurulmuş alan önceliklidir. ("iade_kargo" eşlenmez: temada "kim öder", PivoXML'de "kargo firmaları".)
 */
add_filter(
	'pm_facts',
	static function ( array $f ): array {
		$s = get_option( 'vst_settings', array() );
		$s = is_array( $s ) && isset( $s['seller'] ) && is_array( $s['seller'] ) ? $s['seller'] : array();
		if ( ! $s ) {
			return $f;
		}
		$v    = static fn( string $k ): string => trim( (string) ( $s[ $k ] ?? '' ) );
		$map  = array( 'unvan' => $v( 'unvan' ), 'adres' => $v( 'adres' ), 'telefon' => $v( 'telefon' ), 'eposta' => $v( 'eposta' ), 'mersis' => $v( 'mersis' ), 'vergi' => trim( $v( 'vergi_dairesi' ) . ( $v( 'vergi_dairesi' ) && $v( 'vergi_no' ) ? ' / ' : '' ) . $v( 'vergi_no' ) ) );
		foreach ( $map as $k => $val ) {
			if ( ( null === ( $f[ $k ] ?? null ) || '' === $f[ $k ] ) && '' !== $val ) {
				$f[ $k ] = $val;
			}
		}
		return $f;
	}
);

/** PivoXML'in sözleşme motorunun yönettiği sayfa mı (Mesafeli Satış, Ön Bilgilendirme…)? */
function pm_pivoxml_contract_page( int $id ): bool {
	if ( ! $id || ! class_exists( 'VST_Contracts' ) || ! method_exists( 'VST_Contracts', 'docs' ) ) {
		return false;
	}
	return in_array( (string) get_post_field( 'post_name', $id ), array_column( ( new VST_Contracts() )->docs(), 'slug' ), true );
}

/**
 * Sözleşme sayfası PivoXML'in şablonunu gösterir (tek kaynak: Velocity → Sözleşmeler). Satıcı bilgileri PivoXML'in
 * public_view filtresiyle (öncelik 20) dolar; alıcı/sipariş alanları "sipariş sırasında doldurulur" olur.
 * Elementor'un içerik filtresinden (9) sonra çalışır; şablon boşsa sayfanın kendi içeriği kalır.
 */
add_filter(
	'the_content',
	static function ( $content ) {
		$id = (int) get_the_ID();
		if ( is_admin() || ! is_singular( 'page' ) || $id !== (int) get_queried_object_id() || ! pm_pivoxml_contract_page( $id ) || ! class_exists( 'VST_Contract_Templates' ) ) {
			return $content;
		}
		$tpl = (string) VST_Contract_Templates::get( (string) get_post_field( 'post_name', $id ) );
		return '' !== trim( wp_strip_all_tags( $tpl ) ) ? wp_kses_post( $tpl ) : $content;
	},
	15
);
