<?php
use Pivomart\PopupRules as PR;

function pmp( array $o = array() ): array {
	return PR::normalize( array_merge( array( 'id' => 1, 'type' => 'campaign', 'title' => 'X' ), $o ) );
}

function test_popup_normalize_defaults_and_clamps() {
	$p = PR::normalize( array( 'id' => 5, 'type' => 'bogus', 'trigger' => 'delay', 'value' => 999, 'freq' => 'days', 'days' => 0, 'device' => 'tv', 'prio' => 50 ) );
	t_eq( 'campaign', $p['type'], 'bilinmeyen tür → campaign' );
	t_eq( 120, $p['value'], 'gecikme en çok 120 sn' );
	t_eq( 1, $p['days'], 'gün en az 1' );
	t_eq( 'all', $p['device'], 'bilinmeyen cihaz → all' );
	t_eq( 10, $p['prio'], 'öncelik 1–10' );
	$s = PR::normalize( array( 'trigger' => 'scroll', 'value' => 3 ) );
	t_eq( 10, $s['value'], 'kaydırma en az %10' );
	t_eq( 'all', PR::normalize( array() )['target'], 'varsayılan hedef tüm site' );
}

function test_popup_active_window() {
	$now = 1793350000;
	t_true( PR::active( pmp(), $now ), 'tarihsiz → etkin' );
	t_eq( false, PR::active( pmp( array( 'start' => $now + 60 ) ), $now ), 'başlamadı' );
	t_eq( false, PR::active( pmp( array( 'end' => $now - 1 ) ), $now ), 'bitti' );
	t_eq( false, PR::active( pmp( array( 'camp_end' => $now - 1 ) ), $now ), 'bağlı kampanya bitti' );
	t_true( PR::active( pmp( array( 'start' => $now - 10, 'end' => $now + 10 ) ), $now ), 'pencere içinde' );
}

function test_popup_targeting() {
	$home = array( 'home' => true, 'cats' => array(), 'product' => 0, 'page' => 0, 'campaign' => false );
	$prod = array( 'home' => false, 'cats' => array( 7, 3 ), 'product' => 55, 'page' => 0, 'campaign' => false );
	$page = array( 'home' => false, 'cats' => array(), 'product' => 0, 'page' => 12, 'campaign' => false );
	$camp = array( 'home' => false, 'cats' => array(), 'product' => 0, 'page' => 0, 'campaign' => true );
	t_true( PR::matches( pmp(), $page ), 'tüm site' );
	t_true( PR::matches( pmp( array( 'target' => 'home' ) ), $home ), 'anasayfa' );
	t_eq( false, PR::matches( pmp( array( 'target' => 'home' ) ), $prod ), 'anasayfa ≠ ürün' );
	t_true( PR::matches( pmp( array( 'target' => 'cats', 'ids' => array( 3 ) ) ), $prod ), 'ürünün üst kategorisi eşleşir' );
	t_eq( false, PR::matches( pmp( array( 'target' => 'cats', 'ids' => array( 9 ) ) ), $prod ), 'başka kategori' );
	t_true( PR::matches( pmp( array( 'target' => 'products', 'ids' => array( 55 ) ) ), $prod ), 'seçili ürün' );
	t_true( PR::matches( pmp( array( 'target' => 'pages', 'ids' => array( 12 ) ) ), $page ), 'seçili sayfa' );
	t_true( PR::matches( pmp( array( 'target' => 'campaigns' ) ), $camp ), 'kampanya sayfaları' );
	t_eq( false, PR::matches( pmp( array( 'target' => 'cats', 'ids' => array() ) ), $prod ), 'boş seçim hiçbir yerde' );
}

function test_popup_candidates_order_and_client() {
	$ctx  = array( 'home' => true, 'cats' => array(), 'product' => 0, 'page' => 0, 'campaign' => false );
	$list = array(
		pmp( array( 'id' => 1, 'prio' => 3 ) ),
		pmp( array( 'id' => 2, 'prio' => 8 ) ),
		pmp( array( 'id' => 3, 'prio' => 8, 'target' => 'pages', 'ids' => array( 99 ) ) ),
		pmp( array( 'id' => 4, 'prio' => 5, 'end' => 100 ) ),
		pmp( array( 'id' => 5, 'prio' => 8 ) ),
	);
	$c = PR::candidates( $list, $ctx, 1793350000 );
	t_eq( array( 5, 2, 1 ), array_column( $c, 'id' ), 'öncelik yüksek önce, eşitse yeni önce; uymayan/biten yok' );
	$j = PR::client( $c[0] );
	t_eq( array( 'id', 'type', 'trigger', 'value', 'device', 'audience', 'visitor', 'freq', 'days', 'start', 'end' ), array_keys( $j ), 'istemciye yalnız kurallar (içerik yok)' );
}
