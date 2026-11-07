<?php
/**
 * Kalabalık ayar sekmelerinin alt bölümleri. Yalnız görünüm içindir: ayarın adı, değeri ve kaydı değişmez.
 * Tema paneli (panel.js) ve PivoXML paneli (eklenti ≥0.73.0 alanın "group" değerini geçirir) aynı bölümleri çizer.
 * Listede olmayan yeni ayar kaybolmaz, "Diğer" bölümünde görünür; yine de buraya eklenmelidir (SettingGroupsTest denetler).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class SettingGroups {

	const OTHER = 'Diğer';

	/** "Ürün kartı ve liste" sekmesi. */
	const CATALOG = array(
		'Kart görünümü'    => array( 'card.variant', 'card.ratio', 'card.second_image', 'card.title_lines', 'card.cart_btn', 'card.qty', 'card.show_wish', 'card.show_compare', 'card.quick_view' ),
		'Kart bilgileri'   => array( 'card.show_brand', 'card.show_cat', 'card.rating', 'card.show_sku', 'card.show_barcode', 'card.show_excerpt', 'card.excerpt_lines', 'card.show_tax', 'card.show_stock', 'card.show_ship' ),
		'Rozetler'         => array( 'card.badge_sale', 'card.badge_new', 'card.new_days', 'card.badge_low_stock', 'card.low_stock', 'card.badge_free_shipping', 'card.badge_best_seller', 'card.badge_price_drop' ),
		'Kategori sayfası' => array( 'archive.variant', 'archive.per_page', 'archive.columns', 'archive.columns_tablet', 'archive.columns_mobile', 'archive.pagination', 'archive.subcat_tiles', 'archive.desc_pos', 'archive.oos', 'archive.noimg_last', 'archive.lowstock_max', 'archive.lists' ),
	);

	/** "Ürün sayfası" sekmesi. */
	const PRODUCT = array(
		'Galeri ve video'   => array( 'product.variant', 'product.gallery_max', 'product.gallery_pad', 'product.gallery_upscale', 'product.video_place', 'product.video_gallery' ),
		'Ürün özeti'        => array( 'product.summary_order', 'product.summary_hidden', 'product.show_brand', 'product.show_sku', 'product.show_barcode', 'product.rating', 'product.show_excerpt', 'product.show_tax', 'product.show_stock', 'product.show_meta' ),
		'Satın alma'        => array( 'product.buy_now', 'product.sticky_bar', 'product.show_actions', 'product.act_wish', 'product.act_compare', 'product.act_share', 'product.act_whatsapp', 'product.ship_line', 'product.payment_line', 'product.stock_bar_max', 'product.low_stock', 'product.social_min', 'product.campaign.text', 'product.campaign.coupon', 'product.member_box', 'product.show_bulk', 'product.bulk.label', 'product.bulk.url' ),
		'Teslimat ve güven' => array( 'product.show_cutoff', 'product.delivery_box', 'product.dbox.logo', 'product.dbox.carrier', 'product.dbox.origin', 'product.dbox.saturday', 'product.dbox.deliver_sat', 'product.dbox.closed', 'product.dbox.same_min', 'product.dbox.same_max', 'product.dbox.region_min', 'product.dbox.region_max', 'product.dbox.other_min', 'product.dbox.other_max', 'product.dbox.far_min', 'product.dbox.far_max', 'product.delivery_tab', 'product.show_trust', 'product.trust' ),
		'İlgili ürünler'    => array( 'product.show_colors', 'product.color_style', 'product.show_relations', 'product.compat_attr', 'product.show_alternatives', 'product.show_alternatives_oos', 'product.show_together', 'product.show_related', 'product.related_count', 'product.related_order', 'product.show_recent' ),
	);

	/**
	 * Alanlara bölüm adını yazar ve bölüm sırasına dizer; bölüm içinde şemadaki sıra korunur.
	 *
	 * @param array<int, array>                 $fields Şema alanları (path zorunlu).
	 * @param array<string, array<int, string>> $groups Bölüm adı → alan yolları.
	 * @return array<int, array>
	 */
	public static function assign( array $fields, array $groups ): array {
		$of = array();
		foreach ( $groups as $label => $paths ) {
			foreach ( $paths as $path ) {
				$of[ $path ] = $label;
			}
		}
		$buckets = array_fill_keys( array_keys( $groups ), array() );
		foreach ( $fields as $fd ) {
			$label               = $of[ $fd['path'] ] ?? self::OTHER;
			$fd['group']         = $label;
			$buckets[ $label ][] = $fd;
		}
		return array_merge( ...array_values( $buckets ) );
	}
}
