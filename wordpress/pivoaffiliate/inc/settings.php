<?php
/**
 * Ayarlar: Pivomart paneline "Affiliate" sekmesi (pm_admin_schema) + varsayılanlar (pm_default_settings).
 * Metin alanları texts.* yoludur → Pivomart pm_txt geçersiz kılması; boş bırakılırsa dil paketindeki metin.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_filter(
	'pm_default_settings',
	static function ( array $d ): array {
		$d['pa'] = array_merge(
			array(
				'lang'    => 'auto',
				'videos'  => true,
				'updated' => true,
				'sticky'  => true,
			),
			(array) ( $d['pa'] ?? array() )
		);
		return $d;
	}
);

add_filter(
	'pm_admin_schema',
	static function ( array $schema ): array {
		$f = static fn( string $path, string $type, string $label, array $extra = array() ) => array_merge( array( 'path' => $path, 'key' => 'v', 'type' => $type, 'label' => $label ), $extra );
		$schema['affiliate'] = array(
			'title'  => 'Affiliate',
			'intro'  => 'PivoAffiliate: ürünler satın alınmaz; ziyaretçi "Amazon\'dan satın al" ile ortaklık kimliğinizle Amazon\'a gider. Ürün verisi (karar özeti, öne çıkanlar, artı/eksi, teknik bilgi, SSS) PivoXML\'den gelir. Metinler boşsa seçili dilin varsayılanı kullanılır.',
			'fields' => array(
				$f(
					'pa.lang',
					'select',
					'Site dili (tema metinleri)',
					array(
						'options' => array(
							array( 'value' => 'auto', 'label' => 'WordPress dili (Ayarlar → Genel)' ),
							array( 'value' => 'tr', 'label' => 'Türkçe' ),
							array( 'value' => 'en', 'label' => 'English' ),
						),
					)
				),
				$f( 'texts.pa_buy', 'text', 'Ürün sayfası butonu (ör. Amazon\'dan satın al / Buy on Amazon)' ),
				$f( 'texts.pa_card_buy', 'text', 'Ürün kartı butonu' ),
				$f( 'texts.pa_sticky_buy', 'text', 'Mobil alt çubuk butonu' ),
				$f( 'texts.pa_buy_note', 'text', 'Butonun altındaki not (boş = gizli)' ),
				$f( 'texts.pa_disclosure', 'textarea', 'Ortaklık açıklaması — Amazon her sayfada ister; boş bırakmayın' ),
				$f( 'pa.videos', 'toggle', 'Ürün videolarını göster' ),
				$f( 'pa.updated', 'toggle', 'Ürün sayfasında son güncelleme tarihini göster' ),
				$f( 'pa.sticky', 'toggle', 'Mobilde altta sabit "Amazon\'da gör" çubuğu' ),
			),
		);
		return $schema;
	}
);

/** Ayar okuma (Pivomart yüklenmeden çağrılırsa varsayılan). */
function pa_opt( string $key, $default = null ) {
	return class_exists( '\Pivomart\Settings' ) ? \Pivomart\Settings::get( 'pa.' . $key, $default ) : $default;
}
