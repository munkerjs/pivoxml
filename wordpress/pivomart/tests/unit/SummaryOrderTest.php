<?php
use Pivomart\SummaryOrder;

function test_summary_order_default_unchanged() {
	$def = array_keys( SummaryOrder::PARTS );
	t_eq( $def, SummaryOrder::effective( array() ), 'boş liste = bugünkü sıra' );
	t_eq( array_map( static fn( $p ) => $p[0], SummaryOrder::PARTS ), SummaryOrder::priorities( array() ), 'boş liste: öncelikler aynı' );
	t_eq( $def, SummaryOrder::effective( $def ), 'varsayılan sırayla tam liste = aynı sıra' );
	t_eq( array_map( static fn( $p ) => $p[0], SummaryOrder::PARTS ), SummaryOrder::priorities( $def ), 'tam varsayılan liste: öncelikler aynı' );
}

function test_summary_order_clean() {
	t_eq( array( 'price', 'title' ), SummaryOrder::clean( array( 'price', 'yok', 'title', 'price', 5, null ) ), 'bilinmeyen/tekrar/sayı atılır' );
	t_eq( array(), SummaryOrder::clean( 'title' ), 'liste değilse boş' );
}

function test_summary_order_slots() {
	// Fiyat başlığın üstüne: iki bileşen 5 ve 10 yuvalarını paylaşır; diğerleri yerinde.
	$p = SummaryOrder::priorities( array( 'price', 'title' ) );
	t_eq( 5, $p['price'] );
	t_eq( 10, $p['title'] );
	t_eq( 6, $p['rating'], 'listede olmayan yerinde' );
	t_eq( array( 'price', 'rating', 'brand', 'title' ), array_slice( SummaryOrder::effective( array( 'price', 'title' ) ), 0, 4 ) );

	// Teslimat kutusu fiyatın hemen altına (yuva 10'dan sonra gelen ilk yuva): kutu en üst yuvaları paylaşır.
	$order = array( 'title', 'rating', 'brand', 'price', 'delivery_box', 'member', 'price_ext' );
	$p     = SummaryOrder::priorities( $order );
	t_eq( 12, $p['delivery_box'], 'kutu 12. yuvaya' );
	t_eq( 12, $p['member'] );
	t_eq( 31, $p['price_ext'], 'son listelenen en büyük yuvayı alır' );
	t_eq( array( 'title', 'rating', 'brand', 'price', 'delivery_box', 'member', 'campaign' ), array_slice( SummaryOrder::effective( $order ), 0, 7 ), 'aynı öncelikte liste sırası' );

	// Güven kutuları en üste: başlık yuvası 5'i alır, eklentinin 11'deki rozeti yine "fiyattan sonra" yuvasında kalır.
	$all = array_keys( SummaryOrder::PARTS );
	array_unshift( $all, 'trust' );
	$p = SummaryOrder::priorities( $all );
	t_eq( 5, $p['trust'] );
	t_eq( 6, $p['title'] );
	t_eq( 45, $p['meta'], 'son bileşen en büyük yuvada' );
	t_eq( 'trust', SummaryOrder::effective( $all )[0] );
}

function test_summary_order_options() {
	$o = SummaryOrder::options();
	t_eq( count( SummaryOrder::PARTS ), count( $o ) );
	t_eq( array( 'value' => 'title', 'label' => 'Ürün adı' ), $o[0] );
}

function test_summary_hidden_clean() {
	t_eq( array(), SummaryOrder::clean_hidden( null ), 'boş = hepsi görünür' );
	t_eq( array(), SummaryOrder::clean_hidden( 'stock' ), 'liste değilse boş' );
	// Varsayılan sıraya dizilir; bilinmeyen, tekrar, sayı ve kilitli (ad/fiyat/sepete ekle) atılır.
	t_eq( array( 'rating', 'stock', 'trust' ), SummaryOrder::clean_hidden( array( 'trust', 'price', 'stock', 'yok', 'stock', 3, 'title', 'rating', 'add_to_cart' ) ) );
	t_eq( false, SummaryOrder::visible( 'stock', array( 'stock' ) ) );
	t_eq( true, SummaryOrder::visible( 'price', array( 'price' ) ), 'fiyat gizlenemez (Merchant)' );
	t_eq( true, SummaryOrder::visible( 'stock', array() ) );
}

function test_summary_hidden_options() {
	$o    = SummaryOrder::hide_options();
	$vals = array_column( $o, 'value' );
	t_eq( count( SummaryOrder::PARTS ) - count( SummaryOrder::LOCKED ), count( $o ), 'kilitliler dışında hepsi' );
	foreach ( SummaryOrder::LOCKED as $k ) {
		t_eq( false, in_array( $k, $vals, true ), $k . ' gizle listesinde yok' );
	}
	foreach ( array_keys( SummaryOrder::ALSO ) as $k ) {
		t_eq( true, isset( SummaryOrder::PARTS[ $k ] ), $k . ' bilinen bileşen' );
	}
	$by = array_column( $o, 'label', 'value' );
	t_eq( true, false !== strpos( $by['stock'], '«Stok durumu satırı» ayarı açık olmalı' ), 'ayrı ayarı etikette' );
	t_eq( 'Kargo kesim saati sayacı — ayrıca «"Bugün kargoda — kalan süre" satırı» ayarı açık olmalı', $by['cutoff'] );
	t_eq( '"Son 30 günde N adet satıldı"', $by['social'], 'ayrı ayarı yoksa yalın etiket' );
}

function test_summary_hidden_sira_degismez() {
	// Gizleme sıra listesini etkilemez (eski kayıtlar aynen): öncelikler yalnız sıradan hesaplanır.
	$order = array( 'price', 'title' );
	t_eq( SummaryOrder::priorities( $order ), SummaryOrder::priorities( SummaryOrder::clean( $order ) ) );
}

function test_summary_hidden_schema() {
	// Panel/PivoXML kaydı Schema::sanitize'dan geçer: "checks" yalnız gizlenebilir anahtarları kabul eder.
	$f = array( array( 'key' => 'h', 'type' => 'checks', 'options' => SummaryOrder::hide_options() ) );
	t_eq( array( 'h' => array( 'stock', 'trust' ) ), Pivomart\Schema::sanitize( $f, array( 'h' => array( 'stock', 'price', 'trust', 'stock', 'yok' ) ) ), 'fiyat/bilinmeyen/tekrar atılır' );
	t_eq( array( 'h' => array() ), Pivomart\Schema::sanitize( $f, array() ), 'varsayılan boş' );
	t_eq( array( 'h' => array( 'meta' ) ), Pivomart\Schema::sanitize( $f, array( 'h' => '["meta"]' ) ), 'JSON metin' );
	t_eq( array( 'h' => array( 'bulk', 'oos' ) ), Pivomart\Schema::sanitize( $f, array( 'h' => 'bulk, oos' ) ), 'virgüllü metin (eski panelin düz metin kutusu)' );
}
