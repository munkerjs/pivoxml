<?php
use Pivomart\Bulk;

function test_bulk_parse_and_resolve() {
	t_eq( 'default', Bulk::parse( '' )['mode'], 'boş meta = site ayarı' );
	t_eq( 'default', Bulk::parse( '{bozuk' )['mode'] );
	$p = Bulk::parse( json_encode( array( 'mode' => 'show', 'label' => ' <b>Kurumsal</b>  sipariş ', 'url' => 'javascript:alert(1)', 'minQty' => '50', 'text' => 'Firmanıza özel fiyat' ) ) );
	t_eq( 'Kurumsal sipariş', $p['label'], 'etiket temizlenir' );
	t_eq( '', $p['url'], 'güvensiz adres atılır' );
	t_eq( 50, $p['minQty'] );
	$site = array( 'label' => 'Site metni', 'url' => 'https://site.test/teklif' );
	t_eq( null, Bulk::resolve( false, $site, Bulk::parse( '' ) ), 'site kapalı + varsayılan = yok' );
	$r = Bulk::resolve( false, $site, $p );
	t_eq( 'Kurumsal sipariş', $r['label'], 'show: site kapalıyken de görünür' );
	t_eq( 'https://site.test/teklif', $r['url'], 'boş adres site adresine düşer' );
	t_eq( null, Bulk::resolve( true, $site, Bulk::parse( array( 'mode' => 'hide' ) ) ), 'hide: gizlenir' );
	t_eq( 'Site metni', Bulk::resolve( true, $site, Bulk::parse( array() ) )['label'] );
	t_eq( 'mailto:satis@site.test', Bulk::parse( array( 'url' => 'mailto:satis@site.test' ) )['url'] );
}
