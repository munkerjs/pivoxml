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
