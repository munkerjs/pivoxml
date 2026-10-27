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

	/** Elementor editörü / önizlemesi içinde mi (şablon düzenlenirken örnek veriyle render için). */
	protected function vst_is_editor() {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return false;
		}
		$el = \Elementor\Plugin::$instance;
		return ( isset( $el->editor ) && $el->editor->is_edit_mode() ) || ( isset( $el->preview ) && $el->preview->is_preview_mode() );
	}

	/** Editörde, ilgili sayfa dışında görünecek açıklayıcı yer tutucu (ön yüzde hiçbir şey basmaz). */
	protected function vst_editor_note( $text ) {
		if ( $this->vst_is_editor() ) {
			echo '<div class="vst-el-note">' . esc_html( $text ) . '</div>';
		}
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
