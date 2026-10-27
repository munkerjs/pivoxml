<?php
/**
 * Tüm Velocity Elementor widget'larının SOYUT temeli.
 *
 * Ortak davranış burada toplanır ki gelecekteki her widget (Kategori Vitrini, Banner, Geri Sayım,
 * Fayda Kutuları…) tutarlı olsun: hepsi "Velocity" kategorisine düşer, ortak kontrol yardımcıları
 * paylaşır. Bu dosya YALNIZ Elementor yüklüyken (register_widgets içinden) require edilir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Base
 */
abstract class VST_Widget_Base extends \Elementor\Widget_Base {

	/** Tüm Velocity widget'ları tek kategoride toplanır. */
	public function get_categories() {
		return array( 'velocity' );
	}

	/** Panelde arama için ortak anahtar kelimeler (alt sınıflar ekler). */
	public function get_keywords() {
		return array( 'velocity', 'woocommerce' );
	}

	/**
	 * Ürün kaynağı seçenekleri — ürün gösteren widget'lar paylaşır.
	 *
	 * @return array<string,string>
	 */
	protected function vst_source_options() {
		return array(
			'best_selling' => __( 'Çok satanlar', 'velocity-storefront' ),
			'recent'       => __( 'En yeniler', 'velocity-storefront' ),
			'featured'     => __( 'Öne çıkanlar', 'velocity-storefront' ),
			'sale'         => __( 'İndirimdekiler', 'velocity-storefront' ),
			'top_rated'    => __( 'En beğenilenler', 'velocity-storefront' ),
			'category'     => __( 'Kategoriden', 'velocity-storefront' ),
			'ids'          => __( 'Belirli ürünler (ID)', 'velocity-storefront' ),
		);
	}
}
