<?php
use Pivomart\Package;

function test_paket_basvuru_cozumu() {
	$map = array( 'img:hero' => 55, 'cat:agac' => 12, 'brand:acme' => 7, 'sku:A1' => 101, 'sku:A2' => 102, 'catlink:agac' => '/kategori/agac/' );
	$res = static fn( string $kind, string $key ) => $map[ $kind . ':' . $key ] ?? null;
	$rep = array();
	$in  = array(
		'image'  => '@img:hero',
		'source' => array( 'type' => 'category', 'term' => '@cat:agac', 'limit' => 8 ),
		'brand'  => array( 'type' => 'brand', 'term' => '@brand:acme' ),
		'ids'    => array( 'type' => 'ids', 'ids' => array( '@sku:A1', '@sku:YOK', '@sku:A2' ) ),
		'link'   => '@catlink:agac',
		'text'   => 'Merhaba @dünya',
		'demo'   => '@cat1',
	);
	$out = Package::resolve( $in, $res, $rep );
	t_eq( 55, $out['image'], 'görsel kimliği' );
	t_eq( 12, $out['source']['term'], 'kategori kimliği' );
	t_eq( 7, $out['brand']['term'], 'marka kimliği' );
	t_eq( array( 101, 102 ), $out['ids']['ids'], 'bulunamayan ürün listeden düşer, sıra korunur' );
	t_eq( array( 'url' => '/kategori/agac/', 'label' => '', 'new_tab' => false ), $out['link'], 'bağlantı nesnesi' );
	t_eq( 'Merhaba @dünya', $out['text'], 'başvuru olmayan metin aynen kalır' );
	t_eq( '@cat1', $out['demo'], 'demo yer tutucusu sonraki çözücüye bırakılır' );
	t_eq( array( 'sku:YOK' ), $rep, 'bulunamayan raporlanır' );
}

function test_paket_cozulemeyen_kategori_kaynagi() {
	$rep = array();
	$out = Package::resolve( array( 'type' => 'category', 'term' => '@cat:yok', 'limit' => 6 ), static fn() => null, $rep );
	t_eq( array( 'type' => 'best_selling', 'limit' => 6 ), $out, 'kategori yoksa çok satanlara döner' );
	$out = Package::resolve( array( 'type' => 'ids', 'ids' => array( '@sku:x' ), 'limit' => 4 ), static fn() => null, $rep );
	t_eq( array( 'type' => 'best_selling', 'limit' => 4 ), $out, 'hiç ürün çözülemezse çok satanlara döner' );
	$out = Package::resolve( array( 'image' => '@img:x', 'link' => '@pagelink:yok' ), static fn() => null, $rep );
	t_eq( array( 'image' => 0, 'link' => array( 'url' => '/', 'label' => '', 'new_tab' => false ) ), $out, 'görsel 0, bağlantı ana sayfa' );
	t_eq( array( 'cat:yok', 'sku:x', 'img:x', 'pagelink:yok' ), $rep );
}

function test_paket_baglanti_etiketi_korunur() {
	$rep = array();
	$out = Package::resolve( array( 'link' => array( 'url' => '@catlink:agac', 'label' => 'Ağaçlar', 'new_tab' => false ) ), static fn( $k, $s ) => 'catlink' === $k ? '/kategori/agac/' : null, $rep );
	t_eq( array( 'url' => '/kategori/agac/', 'label' => 'Ağaçlar', 'new_tab' => false ), $out['link'] );
	$out = Package::resolve( array( 'url' => '@pagelink:yok', 'label' => 'X' ), static fn() => null, $rep );
	t_eq( array( 'url' => '/', 'label' => 'X' ), $out, 'bulunamayan adres ana sayfa, etiket korunur' );
}

function test_paket_ayar_duzlestirme() {
	$flat = Package::flatten( array( 'tokens' => array( 'primary' => '#111', 'radius' => 8 ), 'header.variant' => 'compact', 'footer' => array( 'props' => array( 'social' => array( array( 'icon' => 'brand-x' ) ) ) ) ), static fn( string $p ) => in_array( $p, array( 'tokens.primary', 'tokens.radius', 'header.variant', 'footer.props.social' ), true ) );
	t_eq( array( 'tokens.primary' => '#111', 'tokens.radius' => 8, 'header.variant' => 'compact', 'footer.props.social' => array( array( 'icon' => 'brand-x' ) ) ), $flat, 'iç içe + noktalı yollar, bilinen yolda durur' );
	$flat = Package::flatten( array( 'yok' => array( 'x' => 1 ) ), static fn() => false );
	t_eq( array( 'yok.x' => 1 ), $flat, 'bilinmeyen yaprak yolu korunur (çağıran hata verir)' );
}

function test_paket_dusen_ogeler() {
	$raw   = array( 'sections' => array( array( 'id' => 'a', 'items' => array( array( 'id' => 'x', 'c' => 'banner', 'v' => 'overlay' ), array( 'id' => 'y', 'c' => 'yok', 'v' => 'v' ) ) ) ) );
	$clean = array( 'sections' => array( array( 'id' => 'a', 'items' => array( array( 'id' => 'x', 'c' => 'banner', 'v' => 'overlay' ) ) ) ) );
	t_eq( array( 'a/y (yok:v)' ), Package::dropped( $raw, $clean ), 'doğrulamada düşen öğe adıyla raporlanır' );
	t_eq( array(), Package::dropped( $clean, $clean ) );
}

function test_paket_sayfa_yuvasi() {
	t_eq( array( 'page', 'iletisim' ), Package::page_slot( 'page:@iletisim' ) );
	t_eq( array( 'id', '15' ), Package::page_slot( 'page:15' ) );
	t_eq( array( 'slot', 'home' ), Package::page_slot( 'home' ) );
	t_eq( null, Package::page_slot( 'page:@Kötü Slug' ) );
}
