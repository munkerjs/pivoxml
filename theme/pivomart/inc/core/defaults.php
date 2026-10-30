<?php
/**
 * Tüm tema ayarlarının varsayılanları. Kayıtlı ayarlar (pm_settings) bunun üstüne yazılır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

return array(
	'tokens'       => array(
		'primary'   => '#df352e',
		'secondary' => '#2c428b',
		'text'      => '#242424',
		'muted'     => '#6b6f76',
		'surface'   => '#ffffff',
		'surface2'  => '#f5f6f8',
		'border'    => '#e6e8ec',
		'success'   => '#1f8f4e',
		'danger'    => '#d93025',
		'warning'   => '#c77700',
		'radius'    => 10,
		'radius_lg' => 16,
		'container' => 1600,
		'font'      => 'Inter',
	),
	'brand'        => array(
		'logo'        => 0,
		'logo_width'  => 200,
		'tagline'     => '',
	),
	'announcement' => array(
		'variant' => 'default',
		'props'   => array(
			'enabled'  => true,
			'text'     => '{ucretsiz_kargo_esigi} ve üzeri siparişlerde kargo bedava',
			'link'     => array( 'url' => '', 'label' => '', 'new_tab' => false ),
			'personal' => true,
		),
	),
	'header'       => array(
		'variant' => 'search-center',
		'props'   => array(
			'sticky'        => true,
			'search_cats'   => false,
			'search_ph'     => 'Ürün, marka veya kategori ara…',
			'show_phone'    => true,
			'cats_label'    => 'Tüm Kategoriler',
		),
	),
	'mobile'       => array(
		'variant' => 'default',
		'props'   => array(
			'bottom_nav' => true,
		),
	),
	'footer'       => array(
		'variant' => 'columns',
		'props'   => array(
			'about'    => '',
			'social'   => array(),
			'payments' => array( 'visa', 'mastercard', 'troy', 'havale' ),
		),
	),
	'card'         => array(
		'variant'      => 'shadow',
		'second_image' => true,
		'show_brand'   => true,
		'show_rating'  => true,
		'quick_view'   => false,
		'qty'          => true,
		'new_days'     => 30,
		'low_stock'    => 5,
	),
	'archive'      => array(
		'variant'    => 'sidebar-left',
		'per_page'   => 24,
		'columns'    => 4,
		'columns_tablet' => 3,
		'columns_mobile' => 2,
		'oos'        => '',
		'lists'      => array(),
		'pagination' => 'numbers',
		'desc_pos'   => 'after',
	),
	'cookie-notice' => array(
		'variant' => 'bar',
		'props'   => array( 'enabled' => true ),
	),
	'product'      => array(
		'variant'      => 'thumbs-bottom',
		'sticky_bar'   => true,
		'buy_now'      => true,
		'ship_line'    => true,
		'show_related'      => true,
		'show_bulk'         => true,
		'related_count'     => 10,
		'related_order'     => 'best',
		'show_alternatives' => true,
		'show_together'     => true,
		'show_recent'       => true,
		'show_relations'    => true,
		'payment_line' => true,
		'social_min'   => 5,
		'stock_bar_max'=> 20,
		'low_stock'    => 5,
		'campaign'     => array( 'text' => '', 'coupon' => '' ),
		'bulk'         => array( 'label' => 'Kurumsal / toplu alım için teklif alın', 'url' => '' ),
		'trust'        => array(
			array( 'icon' => 'shield-check', 'title' => 'Güvenli ödeme', 'text' => 'Ödemeleriniz şifreli bağlantıyla alınır' ),
			array( 'icon' => 'truck', 'title' => '{ucretsiz_kargo_esigi} üzeri kargo bedava', 'text' => '{kargo_firmasi} ile gönderim' ),
			array( 'icon' => 'refresh', 'title' => '{iade_suresi} gün içinde iade', 'text' => 'Koşullar İade sayfasında' ),
			array( 'icon' => 'receipt', 'title' => 'Faturalı satış', 'text' => 'Her siparişe fatura düzenlenir' ),
		),
		'delivery_tab' => "Siparişleriniz {kargo_firmasi} ile gönderilir.\n{ucretsiz_kargo_esigi} ve üzeri siparişlerde kargo ücretsizdir; altındaki siparişlerde kargo ücreti {kargo_ucreti}.\nSiparişler {hazirlik_gunu} iş günü içinde kargoya verilir.\nÜrünü teslim aldıktan sonra {iade_suresi} gün içinde iade edebilirsiniz.",
		'compat_attr'  => '',
	),
	'cart'         => array(
		'drawer_suggest'         => 4,
		'page_suggest'           => 4,
		'simple_shipping'        => true,
		'checkout_coupon_hidden' => true,
		'bacs_cancel_days'       => 0,
	),
	'tracking'     => array(
		'ga4'       => '',
		'ads'       => '',
		'ads_label' => '',
		'consent'   => true,
		'enhanced'  => true,
	),
	'account'      => array(
		'terms_page' => 0,
		'kvkk_page'  => 0,
		'title'      => 'Üye ol, alışverişin kolaylaşsın',
		'benefits'   => array(
			array( 'icon' => 'clipboard-list', 'title' => 'Siparişlerin tek ekranda', 'text' => 'Tüm siparişlerini ve durumlarını Hesabım sayfasından izle' ),
			array( 'icon' => 'bolt', 'title' => 'Daha hızlı ödeme', 'text' => 'Adres ve fatura bilgilerin kayıtlı kalır, her seferinde yazmazsın' ),
			array( 'icon' => 'building-store', 'title' => 'Kurumsal alımlar kolay', 'text' => 'Firma fatura bilgilerini bir kez gir, her siparişte hazır olsun' ),
			array( 'icon' => 'lock', 'title' => 'Güvenli hesap', 'text' => 'Bilgilerin şifreli bağlantıyla korunur' ),
		),
	),
	'facts'        => array(
		'zone_id'       => 0,
		'kesim_saati'   => '',
		'hazirlik_gunu' => '',
		'iade_suresi'   => 14,
		'iade_kargo'    => '',
		'unvan'         => '',
		'adres'         => '',
		'telefon'       => '',
		'eposta'        => '',
		'mersis'        => '',
		'vergi'         => '',
		'whatsapp'      => '',
		'calisma_saatleri' => '',
	),
);
