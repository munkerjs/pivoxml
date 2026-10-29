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
			'search_cats'   => true,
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
		'variant'      => 'bordered',
		'second_image' => true,
		'show_brand'   => true,
		'show_rating'  => true,
		'new_days'     => 30,
		'low_stock'    => 5,
	),
	'archive'      => array(
		'variant'    => 'sidebar-left',
		'per_page'   => 24,
		'columns'    => 4,
		'pagination' => 'load_more',
		'desc_pos'   => 'after',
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
	),
);
