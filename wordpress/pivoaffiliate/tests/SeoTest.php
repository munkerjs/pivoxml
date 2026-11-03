<?php
// 1.2.0 SEO/GEO yapısal veri: teknik özellikler (additionalProperty), liste sayfası (CollectionPage/ItemList),
// SSS (FAQPage) ve güvenli mod (offers/aggregateRating/review YOK).

function test_jsonld_additional_property() {
	$j = pa_jsonld_review(
		array(
			'url'      => 'https://s/p',
			'headline' => 'Ürün',
			'site'     => 'Site',
			'product'  => array( 'name' => 'Ürün' ),
			'specs'    => array( array( 'name' => 'Ağırlık', 'value' => '1,2 kg' ), array( 'name' => '', 'value' => 'x' ), 'bozuk', array( 'name' => 'Renk', 'value' => 'Siyah' ) ),
		)
	);
	$p = $j['about']['additionalProperty'];
	t_eq( 2, count( $p ), 'boş/bozuk özellik atlanır' );
	t_eq( array( '@type' => 'PropertyValue', 'name' => 'Ağırlık', 'value' => '1,2 kg' ), $p[0] );
	t_eq( false, isset( $j['about']['offers'] ), 'offers yok' );
	t_eq( false, isset( $j['about']['aggregateRating'] ), 'puan yok' );
	t_eq( false, isset( $j['about']['review'] ), 'yorum yok' );
	t_eq( 'Organization', $j['author']['@type'], 'yazar kurum' );
	$none = pa_jsonld_review( array( 'product' => array( 'name' => 'X' ) ) );
	t_eq( false, isset( $none['about']['additionalProperty'] ), 'özellik yoksa alan yok' );
	t_eq( 40, count( pa_jsonld_properties( array_fill( 0, 60, array( 'name' => 'a', 'value' => 'b' ) ) ) ), 'en çok 40' );
}

function test_jsonld_collection() {
	$c = pa_jsonld_collection(
		array(
			'name'  => 'Kahve Makineleri',
			'url'   => 'https://s/kat/kahve/',
			'items' => array( array( 'A', 'https://s/a' ), array( '', 'https://s/x' ), array( 'B', 'https://s/b' ) ),
		)
	);
	t_eq( 'CollectionPage', $c['@type'] );
	t_eq( 'ItemList', $c['mainEntity']['@type'] );
	t_eq( 2, $c['mainEntity']['numberOfItems'] );
	t_eq( 2, $c['mainEntity']['itemListElement'][1]['position'], 'sıra boş öğeyi saymaz' );
	t_eq( false, isset( $c['description'] ), 'boş açıklama atlanır' );
	t_eq( false, isset( pa_jsonld_collection( array( 'name' => 'X' ) )['mainEntity'] ), 'öğe yoksa ItemList yok' );
}

function test_jsonld_faq_structure() {
	$f = pa_jsonld_faq( array( array( 'q' => 'Soru 1?', 'a' => 'Cevap 1.' ), array( 'q' => 'Soru 2?', 'a' => 'Cevap 2.' ) ) );
	t_eq( 'FAQPage', $f['@type'] );
	t_eq( 2, count( $f['mainEntity'] ) );
	t_eq( 'Soru 2?', $f['mainEntity'][1]['name'] );
	t_eq( array( '@type' => 'Answer', 'text' => 'Cevap 1.' ), $f['mainEntity'][0]['acceptedAnswer'] );
}

function test_home_sections_order() {
	$f = array( 'options' => pa_home_sections() );
	t_eq( array( true, 'tabs,hero' ), pa_sanitize_order( $f, ' TABS, hero ,yok,tabs' ), 'bilinmeyen/tekrar atlanır, sıra korunur' );
	t_eq( array( true, 'cats' ), pa_sanitize_order( $f, array( 'cats' ) ) );
	t_eq( array( false, null ), pa_sanitize_order( $f, 5 ), 'sayı geçersiz' );
	t_eq( array(), pa_home_section_list( '' ), 'boş = hepsi gizli' );
	t_eq( array_keys( pa_home_sections() ), pa_home_section_list( pa_settings_defaults()['home']['sections'] ) );
	list( $s, , $invalid ) = pa_settings_apply( pa_settings_defaults(), array( 'home.sections' => 'posts,hero' ), array() );
	t_eq( array(), $invalid );
	t_eq( 'posts,hero', $s['home']['sections'] );
}
