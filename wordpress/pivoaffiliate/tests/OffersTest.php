<?php
function test_clean_offers() {
	$raw = json_encode(
		array(
			array( 'platform' => 'amazon', 'label' => 'Amazon', 'marketplace' => 'Amazon.DE', 'url' => 'https://www.amazon.de/dp/B0?tag=x-21', 'click' => 'https://app.example/api/affiliate/click?t=a' ),
			array( 'platform' => 'etsy', 'label' => 'Etsy', 'marketplace' => 'etsy.com', 'url' => 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=x', 'click' => 'http://insecure/x', 'unavailable' => true ),
			array( 'platform' => 'ebay', 'url' => 'javascript:alert(1)' ),
			array( 'platform' => 'amazon', 'url' => 'https://www.amazon.de/dp/B0?tag=x-21' ),
			array( 'platform' => 'e-bay!', 'url' => 'https://shop.example.com/p/1' ),
			'metin',
		)
	);
	$o = pa_clean_offers( $raw );
	t_eq( 3, count( $o ), 'geçersiz bağlantı, tekrar ve nesne olmayan atılır' );
	t_eq( 'amazon.de', $o[0]['marketplace'] );
	t_eq( 'https://app.example/api/affiliate/click?t=a', $o[0]['click'] );
	t_eq( '', $o[1]['click'], 'tıklama adresi yalnız https' );
	t_eq( true, $o[1]['unavailable'] );
	t_eq( '', $o[2]['key'], 'geçersiz platform anahtarı boşalır' );
	t_eq( array(), pa_clean_offers( '' ) );
	t_eq( array(), pa_clean_offers( '{bozuk' ) );
	$many = array();
	for ( $i = 0; $i < 12; $i++ ) {
		$many[] = array( 'platform' => 'etsy', 'url' => 'https://www.etsy.com/listing/' . $i );
	}
	t_eq( 8, count( pa_clean_offers( json_encode( $many ) ) ), 'en çok 8' );
}

function test_offers_resolve() {
	$fb = array( 'url' => 'https://www.amazon.com/dp/B1?tag=t-20', 'click' => '', 'platform' => pa_platform( 'amazon', 'amazon.com', '' ), 'unavailable' => false, 'marketplace' => 'amazon.com' );
	$r  = pa_offers_resolve( array(), $fb );
	t_eq( 1, count( $r ), 'meta yoksa ürünün kendi bağlantısı tek teklif' );
	t_eq( 'amazon', $r[0]['platform']['key'] );
	t_eq( array(), pa_offers_resolve( array(), array( 'url' => '' ) ), 'bağlantı yoksa teklif yok' );

	$clean = pa_clean_offers(
		json_encode(
			array(
				array( 'platform' => 'amazon', 'marketplace' => 'amazon.com', 'url' => 'https://www.amazon.com/dp/B1?tag=t-20', 'unavailable' => true ),
				array( 'platform' => 'etsy', 'marketplace' => 'etsy.com', 'url' => 'https://www.etsy.com/listing/1' ),
				array( 'platform' => 'ebay', 'marketplace' => 'ebay.de', 'url' => 'https://www.ebay.de/itm/1' ),
				array( 'platform' => 'ebay', 'marketplace' => 'ebay.com', 'url' => 'https://www.ebay.com/itm/1' ),
				array( 'platform' => '', 'label' => 'Kaufland', 'url' => 'https://x.example/1' ),
			)
		)
	);
	$r = pa_offers_resolve( $clean, $fb );
	t_eq( 'etsy', $r[0]['platform']['key'], 'satışta olmayan ana teklif düşer; sıradaki ana olur' );
	t_eq( 4, count( $r ) );
	t_eq( false, $r[0]['dup'] );
	t_eq( true, $r[1]['dup'], 'aynı platform iki kez → pazaryeri yazılır' );
	t_eq( "eBay'de", $r[1]['platform']['da'] );
	t_eq( 'X', $r[3]['platform']['name'], 'bilinmeyen platform alan adından' );

	$all_off = pa_clean_offers( json_encode( array( array( 'platform' => 'amazon', 'url' => 'https://www.amazon.com/dp/B1', 'unavailable' => true ) ) ) );
	t_eq( 1, count( pa_offers_resolve( $all_off, $fb ) ), 'hepsi satışta değilse ana teklif kalır' );

	$label = pa_offers_resolve( pa_clean_offers( json_encode( array( array( 'label' => 'Kaufland', 'url' => 'https://203.0.113.5/x' ) ) ) ), $fb );
	t_eq( 'Kaufland', $label[0]['platform']['name'], 'ad çıkarılamazsa etiket' );
	t_eq( "Kaufland'dan", $label[0]['platform']['dan'] );
}

function test_offer_text_and_disclosure() {
	$amazon = array( 'platform' => pa_platform( 'amazon', '', '' ) );
	$etsy   = array( 'platform' => pa_platform( 'etsy', '', '' ) );
	t_eq( 'pa_buy', pa_offer_text_key( $amazon ) );
	t_eq( 'pa_offer_view', pa_offer_text_key( $etsy ), "Etsy'de gör" );
	t_eq( 'pa_sticky_buy', pa_offer_text_key( $etsy, 'pa_sticky_buy' ), 'kısa bağlam anahtarı korunur' );
	t_eq( array( 'pa_disclosure_amazon' ), pa_disclosure_keys( array( $amazon ) ) );
	t_eq( array( 'pa_disclosure_amazon', 'pa_disclosure' ), pa_disclosure_keys( array( $amazon, $etsy ) ) );
	t_eq( array( 'pa_disclosure' ), pa_disclosure_keys( array( $etsy ) ) );
}

function test_offer_texts_in_packs() {
	$tr = pa_lang_pack( 'tr' );
	$en = pa_lang_pack( 'en' );
	t_eq( "Etsy'de gör", pa_fill( $tr['pa_offer_view'], pa_platform_vars( pa_platform( 'etsy', '', '' ) ) ) );
	t_eq( "eBay'de gör", pa_fill( $tr['pa_offer_view'], pa_platform_vars( pa_platform( 'ebay', '', '' ) ) ) );
	t_eq( "Amazon'dan satın al", pa_fill( $tr['pa_buy'], pa_platform_vars( pa_platform( 'amazon', '', '' ) ) ) );
	t_eq( 'View on Etsy', pa_fill( $en['pa_offer_view'], pa_platform_vars( pa_platform( 'etsy', '', '' ) ) ) );
	t_eq( 'Nereden alınır', $tr['pa_where_to_buy'] );
}
