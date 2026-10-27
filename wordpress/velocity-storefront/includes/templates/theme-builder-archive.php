<?php
/**
 * Theme Builder — mağaza / kategori sayfası şablonu (VST_Theme_Builder::template_include).
 *
 * WooCommerce'in archive-product.php'si yerine: header/footer korunur, içerik atanan vst_block'tan gelir
 * ("Mağaza Sayfası Öğesi" widget'ları: başlık, ürün listesi, filtreler). Ana sorgu (kategori/filtre/sıralama)
 * WooCommerce'inkidir; ürün listesi parçası onu döngüler. AJAX gezinme bölgeleri parçalar tarafından işaretlenir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header( 'shop' );

$vst_tb = (int) apply_filters( 'vst_theme_builder_archive_block', 0 );

echo '<main id="main" class="vst-tb vst-tb-archive">';
echo VST_Blocks::render_block( $vst_tb ); // phpcs:ignore WordPress.Security.EscapeOutput -- Elementor şablon çıktısı (site kendi içeriği)
echo '</main>';

get_footer( 'shop' );
