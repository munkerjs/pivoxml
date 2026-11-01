<?php
use Pivomart\HeaderBuilder as HB;

function test_hb_validate_defaults_and_active() {
	$v = HB::validate( array() );
	t_eq( array( 'active' => '', 'headers' => array() ), $v, 'boş kayıt → klasik header' );
	$v = HB::validate( array( 'active' => 'yok', 'headers' => array( array( 'id' => 'a1', 'name' => '<b>Ana</b>' ) ) ) );
	t_eq( '', $v['active'], 'listede olmayan etkin header → klasik' );
	t_eq( 'Ana', $v['headers'][0]['name'], 'ad etiketsiz' );
	t_eq( true, $v['headers'][0]['desktop']['main']['on'], 'ana satır varsayılan açık' );
	t_eq( false, $v['headers'][0]['desktop']['top']['on'], 'üst satır varsayılan kapalı' );
	$v = HB::validate( array( 'active' => 'a1', 'headers' => array( array( 'id' => 'a1' ), array( 'id' => 'a1' ) ) ) );
	t_eq( 'a1', $v['active'] );
	t_eq( 'a1x', $v['headers'][1]['id'], 'yinelenen kimlik ayrıştırılır' );
}

function test_hb_elements_by_device() {
	$rows = HB::rows( array( 'main' => array( 'l' => array( array( 't' => 'burger' ), array( 't' => 'logo' ), array( 't' => 'zararli' ) ), 'c' => array( array( 't' => 'search', 'o' => array( 'cats' => 1, 'x' => 'y' ) ) ) ) ), 'd' );
	t_eq( array( array( 't' => 'logo', 'o' => array() ) ), $rows['main']['l'], 'masaüstünde hamburger ve bilinmeyen tür atılır' );
	t_eq( array( array( 't' => 'search', 'o' => array( 'cats' => true ) ) ), $rows['main']['c'], 'bilinmeyen seçenek atılır' );
	$m = HB::rows( array( 'main' => array( 'l' => array( array( 't' => 'burger' ), array( 't' => 'search' ) ) ) ), 'm' );
	t_eq( 1, count( $m['main']['l'] ), 'mobilde masaüstü araması yok' );
}

function test_hb_text_and_url_options() {
	$e = HB::element( array( 't' => 'text', 'o' => array( 'text' => '<script>x</script>Merhaba', 'url' => 'javascript:alert(1)' ) ), 'd' );
	t_eq( 'xMerhaba', $e['o']['text'], 'etiketler atılır' );
	t_eq( '', $e['o']['url'], 'javascript: adresi reddedilir' );
	$e = HB::element( array( 't' => 'text', 'o' => array( 'url' => '/kampanyalar/' ) ), 'm' );
	t_eq( '/kampanyalar/', $e['o']['url'] );
}

function test_hb_row_bounds_and_presets() {
	$r = HB::rows( array( 'top' => array( 'on' => 1, 'h' => 9999, 'bg' => 'pink' ) ), 'd' );
	t_eq( 160, $r['top']['h'], 'yükseklik üst sınır' );
	t_eq( 'surface', $r['top']['bg'], 'bilinmeyen arka plan' );
	foreach ( array( 'default', 'centered', 'compact' ) as $p ) {
		$x = HB::preset( $p );
		t_true( count( $x['desktop']['main']['l'] ) > 0 && count( $x['mobile']['main']['c'] ) > 0, 'hazır düzen dolu: ' . $p );
	}
}
