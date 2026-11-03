<?php
/**
 * WooCommerce kurulumu: varlıklar ve varsayılan parçaların değiştirilmesi.
 *
 * KANCA SÖZLEŞMESİ (spec 6A): Bir Woo varsayılan parçası yalnız eşdeğeri AYNI kancaya ve AYNI önceliğe
 * konarak kaldırılır. Kaldırılan her parça aşağıda gerekçesiyle listelenir.
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

add_action(
	'init',
	static function () {
		// Sarmalayıcı: woocommerce.php kendi kapsayıcısını basar.
		remove_action( 'woocommerce_before_main_content', 'woocommerce_output_content_wrapper', 10 );
		remove_action( 'woocommerce_after_main_content', 'woocommerce_output_content_wrapper_end', 10 );
		// Ekmek kırıntısı: aynı kanca/öncelikte kendi biçimimiz (SEOPress varsa onunki).
		remove_action( 'woocommerce_before_main_content', 'woocommerce_breadcrumb', 20 );
		add_action( 'woocommerce_before_main_content', 'pm_breadcrumb', 20 );
		// Kenar çubuğu: arşiv bileşeni kendi filtre panelini basar.
		remove_action( 'woocommerce_sidebar', 'woocommerce_get_sidebar', 10 );

		// Kart (inc/woo/loop.php + components/product-card):
		// - link aç/kapa (before_shop_loop_item 10 / after_shop_loop_item 5): kart kendi bağlantılarını basar.
		remove_action( 'woocommerce_before_shop_loop_item', 'woocommerce_template_loop_product_link_open', 10 );
		remove_action( 'woocommerce_after_shop_loop_item', 'woocommerce_template_loop_product_link_close', 5 );
		// - indirim rozeti + küçük görsel (before_shop_loop_item_title 10): kart görsel kutusunda kendisi basar.
		remove_action( 'woocommerce_before_shop_loop_item_title', 'woocommerce_show_product_loop_sale_flash', 10 );
		remove_action( 'woocommerce_before_shop_loop_item_title', 'woocommerce_template_loop_product_thumbnail', 10 );
		// - başlık (shop_loop_item_title 10): kart başlığı (h3 + 2 satır kırpma).
		remove_action( 'woocommerce_shop_loop_item_title', 'woocommerce_template_loop_product_title', 10 );
		// - sepete ekle (after_shop_loop_item 10): kart, Woo'nun kendi woocommerce_template_loop_add_to_cart()'ını
		//   gövdenin sonunda çağırır (filtreler korunur: PivoXML min adet, GTM4WP).
		remove_action( 'woocommerce_after_shop_loop_item', 'woocommerce_template_loop_add_to_cart', 10 );
		// - kategori kartı başlığı/görseli: kendi alt kategori çiplerimiz var (woocommerce_product_subcategories kullanılmıyor).

		// Arşiv: sonuç sayısı (20) ve sıralama (30) araç çubuğumuzda aynı fonksiyonlarla basılır.
		remove_action( 'woocommerce_before_shop_loop', 'woocommerce_result_count', 20 );
		remove_action( 'woocommerce_before_shop_loop', 'woocommerce_catalog_ordering', 30 );
		// Arşiv açıklaması: Lider'de liste altında (ayar: archive.desc_pos) — bileşen basar.
		remove_action( 'woocommerce_archive_description', 'woocommerce_taxonomy_archive_description', 10 );
		remove_action( 'woocommerce_archive_description', 'woocommerce_product_archive_description', 10 );
		// Sayfalama (after_shop_loop 10): bileşen "daha fazla yükle" ya da numaralı sayfalamayı aynı fonksiyonla basar.
		remove_action( 'woocommerce_after_shop_loop', 'woocommerce_pagination', 10 );
	}
);

/** Ekmek kırıntısı: SEOPress varsa onun (şema dahil), yoksa WooCommerce'in — bizim biçimimizle. */
function pm_breadcrumb(): void {
	$toggles = (array) get_option( 'seopress_toggle_options', array() );
	if ( function_exists( 'seopress_display_breadcrumbs' ) && '1' === (string) ( $toggles['toggle-breadcrumbs'] ?? '' ) ) {
		echo '<nav class="pm-bc pm-container" aria-label="Sayfa yolu">';
		seopress_display_breadcrumbs();
		echo '</nav>';
		return;
	}
	woocommerce_breadcrumb(
		array(
			'delimiter'   => '<span aria-hidden="true">/</span>',
			'wrap_before' => '<nav class="pm-bc" aria-label="Sayfa yolu">',
			'wrap_after'  => '</nav>',
			'home'        => 'Ana sayfa',
		)
	);
}

// Sayfa başına ürün + sütun ayarları.
add_filter( 'loop_shop_per_page', static fn() => (int) Settings::get( 'archive.per_page', 24 ), 20 );
add_filter( 'loop_shop_columns', static fn() => (int) Settings::get( 'archive.columns', 4 ), 20 );

// Woo stilleri: kendi stillerimiz var; sepet/ödeme/hesap Plan B'de yeniden giydirilene kadar Woo'nunkiler orada kalır.
add_filter(
	'woocommerce_enqueue_styles',
	static function ( $styles ) {
		if ( is_cart() || is_checkout() || is_account_page() ) {
			unset( $styles['woocommerce-smallscreen'] );
			return $styles;
		}
		return array();
	}
);

add_action(
	'wp_enqueue_scripts',
	static function () {
		// Ağır sepet parçacıkları betiği hiçbir yerde: sepet sayısı/mini sepet hafif uçtan gelir (inc/woo/ajax.php).
		wp_dequeue_script( 'wc-cart-fragments' );
		// Liste sayfalarında sepete ekleme base.js'te; Woo'nunki (jQuery) gerekmez.
		if ( ! is_product() && ! is_cart() && ! is_checkout() ) {
			wp_dequeue_script( 'wc-add-to-cart' );
		}
		if ( ! is_cart() && ! is_checkout() && ! is_account_page() && ! is_product() ) {
			wp_dequeue_script( 'woocommerce' );
			wp_dequeue_script( 'sourcebuster-js' );
			wp_dequeue_script( 'wc-order-attribution' );
		}
		// WooCommerce blok stilleri (blok kullanılmayan sayfalarda).
		if ( ! is_singular() || ! has_blocks( get_queried_object_id() ) ) {
			wp_dequeue_style( 'wc-blocks-style' );
		}
	},
	100
);

// Kategori görseli olmayan "yer tutucu" yerine bizim nötr yer tutucumuz.
add_filter( 'woocommerce_placeholder_img_src', static fn() => PM_URI . '/assets/placeholder.svg' );

/*
 * Liste görseli kırpılmaz, 420×420 kutuya sığdırılır: tedarikçiden gelen uzun/geniş görsellerde ürünün bir kısmı
 * kesilmez (Woo varsayılanı 1:1 kırpmadır). Kartta kare alana ortalanır (object-fit: contain).
 * Yeni yüklemelerde geçerli; mevcutlar "wp media regenerate" ile yenilenir.
 */
add_filter(
	'woocommerce_get_image_size_thumbnail',
	static fn( $size ) => array( 'width' => 420, 'height' => 420, 'crop' => 0 )
);

/*
 * Kategori sayfasında her zaman ÜRÜNLER: WooCommerce'in kategori "Görüntüleme türü" (alt kategoriler / ikisi birden) ayarı
 * listenin yerine görselsiz, tasarımsız alt kategori kutuları basıyordu. Alt kategoriler zaten üstteki çiplerde ve sol
 * menüde. Ayar: Mağaza/arşiv → "Alt kategori kutuları" (archive.subcat_tiles) açılırsa WooCommerce ayarına geri dönülür.
 */
add_action(
	'wp',
	static function () {
		// WooCommerce kutuları ürün döngüsünün başına bu süzgeçle ekler ve "yalnız alt kategoriler" modunda ürünleri sıfırlar.
		if ( ! \Pivomart\Settings::get( 'archive.subcat_tiles', false ) ) {
			remove_filter( 'woocommerce_product_loop_start', 'woocommerce_maybe_show_product_subcategories' );
		}
	}
);
