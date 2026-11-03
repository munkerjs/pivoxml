<?php
use Pivomart\Facts;

function test_facts_fill() {
	$m = fn( $v ) => number_format( $v, 2, ',', '.' ) . ' ₺';
	t_eq( '2.500,00 ₺ üzeri kargo bedava', Facts::fill( '{ucretsiz_kargo_esigi} üzeri kargo bedava', array( 'ucretsiz_kargo_esigi' => 2500.0 ), $m ) );
	t_eq( null, Facts::fill( '{ucretsiz_kargo_esigi} üzeri', array( 'ucretsiz_kargo_esigi' => null ), $m ), 'eksik değer → null' );
	t_eq( null, Facts::fill( '{kargo_firmasi} ile', array( 'kargo_firmasi' => '' ), $m ), 'boş metin → null' );
	t_eq( 'Hepsijet ile', Facts::fill( '{kargo_firmasi} ile', array( 'kargo_firmasi' => 'Hepsijet' ), $m ) );
	t_eq( '{bilinmeyen} kalır', Facts::fill( '{bilinmeyen} kalır', array(), $m ) );
	t_eq( '14 gün', Facts::fill( '{iade_suresi} gün', array( 'iade_suresi' => 14 ), $m ) );
}

function test_facts_progress() {
	t_eq( null, Facts::progress( 100.0, null, false ) );
	t_eq( array( 'state' => 'progress', 'remaining' => 2160.0, 'percent' => 13 ), Facts::progress( 340.0, 2500.0, false ) );
	t_eq( array( 'state' => 'free', 'remaining' => 0.0, 'percent' => 100 ), Facts::progress( 2600.0, 2500.0, false ) );
	t_eq( array( 'state' => 'free', 'remaining' => 0.0, 'percent' => 100 ), Facts::progress( 10.0, 2500.0, true ), 'ürün bazlı ücretsiz kargo' );
	t_eq( array( 'state' => 'progress', 'remaining' => 2500.0, 'percent' => 0 ), Facts::progress( 0.0, 2500.0, false ) );
}

function test_facts_yontem_okuma() {
	$methods = array(
		array( 'id' => 'flat_rate', 'enabled' => true, 'settings' => array( 'title' => 'Hepsijet Kargo', 'cost' => '115' ) ),
		array( 'id' => 'free_shipping', 'enabled' => true, 'settings' => array( 'requires' => 'min_amount', 'min_amount' => '2500', 'ignore_discounts' => 'no' ) ),
	);
	$r = Facts::from_methods( $methods );
	t_eq( 2500.0, $r['ucretsiz_kargo_esigi'] );
	t_eq( true, $r['ucretsiz_kargo_indirim_sonrasi'] );
	t_eq( 115.0, $r['kargo_ucreti'] );
	t_eq( 'Hepsijet Kargo', $r['kargo_firmasi'] );
	$r2 = Facts::from_methods( array( array( 'id' => 'free_shipping', 'enabled' => true, 'settings' => array( 'requires' => 'coupon', 'min_amount' => '100' ) ) ) );
	t_eq( null, $r2['ucretsiz_kargo_esigi'], 'yalnız kuponla ücretsiz → eşik yok' );
	$r3 = Facts::from_methods( array( array( 'id' => 'free_shipping', 'enabled' => false, 'settings' => array( 'requires' => 'min_amount', 'min_amount' => '100' ) ) ) );
	t_eq( null, $r3['ucretsiz_kargo_esigi'], 'kapalı yöntem okunmaz' );
	$r4 = Facts::from_methods( array( array( 'id' => 'flat_rate', 'enabled' => true, 'settings' => array( 'title' => 'X', 'cost' => '10 * [qty]' ) ) ) );
	t_eq( null, $r4['kargo_ucreti'], 'formüllü ücret → null (uydurma yok)' );
}

function test_facts_kargo_vergi_durumu() {
	$m = fn( $tax ) => array( array( 'id' => 'flat_rate', 'enabled' => true, 'settings' => array_merge( array( 'title' => 'Hepsijet', 'cost' => '115' ), null === $tax ? array() : array( 'tax_status' => $tax ) ) ) );
	t_eq( false, Facts::from_methods( $m( 'none' ) )['kargo_vergili'], 'vergilendirilmez → olduğu gibi' );
	t_eq( true, Facts::from_methods( $m( 'taxable' ) )['kargo_vergili'] );
	t_eq( true, Facts::from_methods( $m( null ) )['kargo_vergili'], 'ayar yoksa Woo varsayılanı vergilendirilir' );
	t_eq( false, Facts::from_methods( array() )['kargo_vergili'] );
}

function test_facts_fill_html() {
	$money = static fn( float $f ) => number_format( $f, 2, ',', '.' ) . ' ₺';
	$facts = array( 'kargo_firmasi' => 'Hepsi<jet>', 'ucretsiz_kargo_esigi' => 500.0, 'iade_suresi' => '' );
	$html  = '<p>Gönderim <strong>{kargo_firmasi}</strong> ile.</p><ul><li>{ucretsiz_kargo_esigi} üzeri ücretsiz</li><li>{iade_suresi} gün iade</li></ul><p>Sabit satır</p>';
	t_eq( '<p>Gönderim <strong>Hepsi&lt;jet&gt;</strong> ile.</p><ul><li>500,00 ₺ üzeri ücretsiz</li></ul><p>Sabit satır</p>', Pivomart\Facts::fill_html( $html, $facts, $money ), 'eksik bilgili madde atılır, değer kaçışlı' );
	t_eq( '', Pivomart\Facts::fill_html( '<ul><li>{iade_suresi}</li></ul>', $facts, $money ), 'tüm maddeleri atılan liste kalmaz' );
	t_true( Pivomart\Facts::is_html( '<p>x</p>' ) );
	t_true( ! Pivomart\Facts::is_html( "Satır 1\nSatır {iade_suresi}" ) );
}
