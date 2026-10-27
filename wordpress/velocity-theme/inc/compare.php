<?php
/**
 * Ürün karşılaştırma — tema-içi (harici eklenti gerekmez).
 *
 * Liste ziyaretçinin tarayıcısında (localStorage `vt_compare`, ürün id'leri) tutulur; tablo verisi bu REST ucundan
 * gelir: GET /wp-json/velocity-theme/v1/compare?ids=12,44,90 → ürün başına fiyat/stok/SKU/marka/kategori/puan,
 * TÜM görünür nitelikler (pa_* + özel), ağırlık/ölçü, kısa açıklama. Satırlar niteliklerin BİRLEŞİMİDİR → aynı
 * şablon ileride "yazıcı modeli → uyumlu kartuşlar" gibi uyumluluk listelerinde de kullanılır (nitelik = model).
 * Paylaşılabilir bağlantı: ?vt-compare=12,44,90 sayfası tabloyu açar (theme.js).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Aynı anda karşılaştırılabilecek en fazla ürün. */
const VT_COMPARE_MAX = 6;

/** Karşılaştırma açık mı (header ayarı; varsayılan açık). */
function vt_compare_enabled() {
	$c = vt_header_conf();
	return ! empty( $c['show_compare'] );
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'velocity-theme/v1',
			'/compare',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true', // yalnız yayındaki ürünlerin herkese açık bilgisi
				'callback'            => 'vt_compare_rest',
				'args'                => array( 'ids' => array( 'type' => 'string', 'required' => true ) ),
			)
		);
	}
);

/** Ürünün markası: WooCommerce Brands → yaygın marka eklentileri → marka niteliği. */
function vt_compare_brand( WC_Product $p ) {
	foreach ( array( 'product_brand', 'pwb-brand', 'yith_product_brand', 'pa_marka', 'pa_brand' ) as $tax ) {
		if ( ! taxonomy_exists( $tax ) ) {
			continue;
		}
		$terms = get_the_terms( $p->get_id(), $tax );
		if ( $terms && ! is_wp_error( $terms ) ) {
			return implode( ', ', wp_list_pluck( $terms, 'name' ) );
		}
	}
	return '';
}

/**
 * Görünür nitelikler: etiket → değer. Varyasyonda üst ürünün nitelikleri + varyasyonun seçili değerleri.
 *
 * @return array<string,array{label:string,value:string}> anahtar = nitelik adı (pa_renk / özel ad)
 */
function vt_compare_attributes( WC_Product $p ) {
	$out    = array();
	$source = $p->is_type( 'variation' ) ? wc_get_product( $p->get_parent_id() ) : $p;
	if ( ! $source ) {
		return $out;
	}
	foreach ( $source->get_attributes() as $key => $attr ) {
		if ( ! $attr instanceof WC_Product_Attribute || ! $attr->get_visible() ) {
			continue;
		}
		if ( $attr->is_taxonomy() ) {
			$values = wc_get_product_terms( $source->get_id(), $attr->get_name(), array( 'fields' => 'names' ) );
		} else {
			$values = $attr->get_options();
		}
		$values = array_filter( array_map( 'trim', array_map( 'strval', (array) $values ) ) );
		if ( ! $values ) {
			continue;
		}
		$out[ (string) $key ] = array(
			'label' => wc_attribute_label( $attr->get_name(), $source ),
			'value' => implode( ', ', $values ),
		);
	}
	if ( $p->is_type( 'variation' ) ) {
		foreach ( $p->get_variation_attributes( false ) as $key => $val ) {
			if ( '' === (string) $val ) {
				continue;
			}
			$term  = taxonomy_exists( $key ) ? get_term_by( 'slug', $val, $key ) : null;
			$out[ (string) $key ] = array(
				'label' => wc_attribute_label( $key, $source ),
				'value' => $term ? $term->name : (string) $val,
			);
		}
	}
	return $out;
}

/** REST: karşılaştırma tablosu verisi. */
function vt_compare_rest( WP_REST_Request $r ) {
	if ( ! function_exists( 'wc_get_product' ) ) {
		return new WP_Error( 'vt_no_wc', 'WooCommerce yok', array( 'status' => 404 ) );
	}
	$ids = array_slice( array_values( array_unique( array_filter( array_map( 'absint', explode( ',', (string) $r->get_param( 'ids' ) ) ) ) ) ), 0, VT_COMPARE_MAX );

	$products   = array();
	$attr_rows  = array(); // anahtar → etiket (ilk görülen sıra)
	foreach ( $ids as $id ) {
		$p = wc_get_product( $id );
		$pid = $p ? ( $p->is_type( 'variation' ) ? $p->get_parent_id() : $id ) : 0;
		if ( ! $p || 'publish' !== get_post_status( $pid ) || ! $p->is_visible() || post_password_required( $pid ) ) {
			continue;
		}
		$attrs = vt_compare_attributes( $p );
		foreach ( $attrs as $k => $a ) {
			if ( ! isset( $attr_rows[ $k ] ) ) {
				$attr_rows[ $k ] = $a['label'];
			}
		}
		$cats    = wc_get_product_category_list( $p->is_type( 'variation' ) ? $p->get_parent_id() : $id, ', ' );
		$img_id  = $p->get_image_id();
		$rating  = (float) $p->get_average_rating();
		$ajax    = $p->is_type( 'simple' ) && $p->is_purchasable() && $p->is_in_stock();
		$weight  = $p->has_weight() ? wc_format_weight( $p->get_weight() ) : '';
		$dims    = $p->has_dimensions() ? wc_format_dimensions( $p->get_dimensions( false ) ) : '';
		$short   = $p->get_short_description();
		if ( '' === trim( wp_strip_all_tags( $short ) ) ) {
			$short = $p->get_description();
		}
		$products[] = array(
			'id'         => $p->get_id(),
			'name'       => $p->get_name(),
			'url'        => $p->get_permalink(),
			'image'      => $img_id ? (string) wp_get_attachment_image_url( $img_id, 'woocommerce_thumbnail' ) : (string) wc_placeholder_img_src( 'woocommerce_thumbnail' ),
			'price_html' => wp_kses_post( $p->get_price_html() ),
			'in_stock'   => $p->is_in_stock(),
			'stock'      => wp_strip_all_tags( wc_get_stock_html( $p ) ) ?: ( $p->is_in_stock() ? __( 'In stock', 'velocity-theme' ) : __( 'Out of stock', 'velocity-theme' ) ),
			'sku'        => (string) $p->get_sku(),
			'brand'      => vt_compare_brand( $p ),
			'category'   => $cats ? wp_strip_all_tags( $cats ) : '',
			'rating'     => $rating > 0 ? round( $rating, 1 ) : 0,
			'reviews'    => (int) $p->get_review_count(),
			'weight'     => $weight,
			'dimensions' => ( $dims && __( 'N/A', 'woocommerce' ) !== $dims ) ? $dims : '',
			'summary'    => wp_trim_words( wp_strip_all_tags( strip_shortcodes( $short ) ), 30, '…' ),
			'attributes' => array_map( static function ( $a ) { return $a['value']; }, $attrs ),
			'cart'       => array(
				'url'  => $p->add_to_cart_url(),
				'ajax' => $ajax,
				'text' => $p->add_to_cart_text(),
			),
		);
	}

	$rows = array(
		array( 'key' => 'price', 'label' => __( 'Price', 'velocity-theme' ) ),
		array( 'key' => 'stock', 'label' => __( 'Availability', 'velocity-theme' ) ),
		array( 'key' => 'rating', 'label' => __( 'Rating', 'velocity-theme' ) ),
		array( 'key' => 'brand', 'label' => __( 'Brand', 'velocity-theme' ) ),
		array( 'key' => 'sku', 'label' => __( 'SKU', 'velocity-theme' ) ),
		array( 'key' => 'category', 'label' => __( 'Category', 'velocity-theme' ) ),
	);
	foreach ( $attr_rows as $k => $label ) {
		$rows[] = array( 'key' => 'attr:' . $k, 'label' => $label );
	}
	$rows[] = array( 'key' => 'weight', 'label' => __( 'Weight', 'velocity-theme' ) );
	$rows[] = array( 'key' => 'dimensions', 'label' => __( 'Dimensions', 'velocity-theme' ) );
	$rows[] = array( 'key' => 'summary', 'label' => __( 'Description', 'velocity-theme' ) );

	$res = rest_ensure_response( array( 'products' => $products, 'rows' => $rows, 'max' => VT_COMPARE_MAX ) );
	if ( ! is_user_logged_in() ) { // üye/B2B fiyatı CDN'de önbelleğe girmesin
		$res->header( 'Cache-Control', 'public, max-age=60' );
	}
	return $res;
}
