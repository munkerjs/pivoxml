<?php
use Pivomart\Schema;

function test_schema_text_ve_varsayilan() {
	$f = [['key' => 'title', 'type' => 'text', 'default' => 'Çok satanlar']];
	t_eq(['title' => 'Çok satanlar'], Schema::sanitize($f, []), 'varsayılan');
	t_eq(['title' => 'Merhaba'], Schema::sanitize($f, ['title' => "  <b>Merhaba</b>\n"]), 'etiket ve boşluk temizlenir');
	t_eq(['title' => 'Çok satanlar'], Schema::sanitize($f, ['title' => ['dizi']]), 'tip yanlışsa varsayılan');
}

function test_schema_order_sirasi() {
	$f = array( array( 'key' => 'o', 'type' => 'order', 'options' => array( array( 'value' => 'a', 'label' => 'A' ), array( 'value' => 'b', 'label' => 'B' ), 'c' ) ) );
	t_eq( array( 'o' => array( 'b', 'a' ) ), Schema::sanitize( $f, array( 'o' => array( 'b', 'x', 'a', 'b', 3 ) ) ), 'bilinmeyen/tekrar atılır, sıra korunur' );
	t_eq( array( 'o' => array() ), Schema::sanitize( $f, array() ), 'varsayılan boş (= bugünkü sıra)' );
	t_eq( array( 'o' => array( 'c', 'a' ) ), Schema::sanitize( $f, array( 'o' => '["c","a"]' ) ), 'JSON metin' );
	t_eq( array( 'o' => array( 'c', 'b' ) ), Schema::sanitize( $f, array( 'o' => 'c, b' ) ), 'virgüllü metin' );
	t_eq( array( 'o' => array() ), Schema::sanitize( $f, array( 'o' => 5 ) ), 'geçersiz tür' );
	t_eq( array( 'o' => array( 'a' ) ), Schema::sanitize( $f, array( 'o' => array( 'k' => 'a' ) ) ), 'anahtarlı dizi değerleriyle' );
}

function test_schema_bilinmeyen_anahtar_atilir() {
	$f = [['key' => 'a', 'type' => 'text', 'default' => '']];
	t_eq(['a' => 'x'], Schema::sanitize($f, ['a' => 'x', 'kotu' => 'y']), 'bilinmeyen atılır');
}

function test_schema_number_sinirlar() {
	$f = [['key' => 'n', 'type' => 'number', 'min' => 1, 'max' => 24, 'default' => 10]];
	t_eq(['n' => 24], Schema::sanitize($f, ['n' => '99']), 'üst sınır');
	t_eq(['n' => 1], Schema::sanitize($f, ['n' => -5]), 'alt sınır');
	t_eq(['n' => 10], Schema::sanitize($f, ['n' => 'abc']), 'sayı değilse varsayılan');
}

function test_schema_select_ve_liste() {
	$f = [
		['key' => 'v', 'type' => 'select', 'options' => ['a', 'b'], 'default' => 'a'],
		['key' => 'c', 'type' => 'select', 'options' => '@cards', 'default' => 'bordered'],
	];
	$ctx = ['lists' => ['cards' => ['bordered', 'minimal']]];
	t_eq(['v' => 'b', 'c' => 'minimal'], Schema::sanitize($f, ['v' => 'b', 'c' => 'minimal'], $ctx));
	t_eq(['v' => 'a', 'c' => 'bordered'], Schema::sanitize($f, ['v' => 'z', 'c' => 'yok'], $ctx), 'izinli değilse varsayılan');
}

function test_schema_link_yalniz_http_veya_goreli() {
	$f = [['key' => 'l', 'type' => 'link', 'default' => ['url' => '', 'label' => '', 'new_tab' => false]]];
	t_eq('https://a.com/x', Schema::sanitize($f, ['l' => ['url' => 'https://a.com/x']])['l']['url']);
	t_eq('/kategori/kalem/', Schema::sanitize($f, ['l' => ['url' => '/kategori/kalem/']])['l']['url']);
	t_eq('', Schema::sanitize($f, ['l' => ['url' => 'javascript:alert(1)']])['l']['url'], 'javascript reddedilir');
	t_eq('', Schema::sanitize($f, ['l' => ['url' => '//evil.com']])['l']['url'], 'protokolsüz dış adres reddedilir');
	t_eq('', Schema::sanitize($f, ['l' => ['url' => "https://a.com/\"><script>"]])['l']['url'], 'tırnak/açılı ayraç reddedilir');
	t_eq(['url' => '/x', 'label' => 'Git', 'new_tab' => true], Schema::sanitize($f, ['l' => ['url' => '/x', 'label' => 'Git', 'new_tab' => 1]])['l']);
}

function test_schema_color() {
	$f = [['key' => 'c', 'type' => 'color', 'default' => 'primary']];
	t_eq(['c' => '#df352e'], Schema::sanitize($f, ['c' => '#DF352E']));
	t_eq(['c' => 'surface'], Schema::sanitize($f, ['c' => 'surface']), 'belirteç adı');
	t_eq(['c' => 'primary'], Schema::sanitize($f, ['c' => 'red;background:url(x)']), 'enjeksiyon reddedilir');
}

function test_schema_image_ve_richtext_ctx() {
	$f = [['key' => 'img', 'type' => 'image', 'default' => 0], ['key' => 't', 'type' => 'richtext', 'default' => '']];
	$ctx = ['attachment_exists' => fn($id) => 5 === $id, 'kses' => fn($s) => strip_tags($s, '<b>')];
	t_eq(['img' => 5, 't' => '<b>a</b>x'], Schema::sanitize($f, ['img' => '5', 't' => '<b>a</b><script>x</script>'], $ctx));
	t_eq(0, Schema::sanitize($f, ['img' => 9], $ctx)['img'], 'olmayan ek → 0');
	t_eq('a', Schema::sanitize($f, ['t' => '<i>a</i>'])['t'], 'kses yoksa tüm etiketler silinir');
}

function test_schema_product_source() {
	$f = [['key' => 's', 'type' => 'product_source', 'default' => ['type' => 'best_selling', 'limit' => 10]]];
	$r = Schema::sanitize($f, ['s' => ['type' => 'category', 'term' => '12', 'limit' => 99, 'ids' => ['3', 'x', 4]]])['s'];
	t_eq('category', $r['type']);
	t_eq(12, $r['term']);
	t_eq(24, $r['limit']);
	t_eq([3, 4], $r['ids']);
	t_eq('best_selling', Schema::sanitize($f, ['s' => ['type' => 'hack']])['s']['type'], 'bilinmeyen tip → varsayılan');
	t_eq(10, Schema::sanitize($f, [])['s']['limit'], 'varsayılan limit');
}

function test_schema_repeater() {
	$f = [['key' => 'items', 'type' => 'repeater', 'max' => 2, 'fields' => [['key' => 't', 'type' => 'text', 'default' => '']], 'default' => []]];
	t_eq(['items' => [['t' => 'a'], ['t' => 'b']]], Schema::sanitize($f, ['items' => [['t' => 'a'], ['t' => 'b'], ['t' => 'c']]]), 'max');
	t_eq(['items' => []], Schema::sanitize($f, ['items' => 'x']), 'dizi değilse varsayılan');
}

function test_schema_toggle_icon_menu_term() {
	$f = [
		['key' => 'on', 'type' => 'toggle', 'default' => false],
		['key' => 'i', 'type' => 'icon', 'default' => 'truck'],
		['key' => 'm', 'type' => 'menu', 'default' => 0],
		['key' => 'k', 'type' => 'term', 'taxonomy' => 'product_cat', 'default' => 0],
	];
	$ctx = ['icons' => ['truck', 'phone'], 'menu_exists' => fn($id) => 3 === $id, 'term_exists' => fn($id, $tax) => 7 === $id && 'product_cat' === $tax];
	t_eq(['on' => true, 'i' => 'truck', 'm' => 3, 'k' => 7], Schema::sanitize($f, ['on' => '1', 'i' => 'yok', 'm' => '3', 'k' => 7], $ctx));
	t_eq(['on' => false, 'i' => 'phone', 'm' => 0, 'k' => 0], Schema::sanitize($f, ['on' => '0', 'i' => 'phone', 'm' => 4, 'k' => 8], $ctx));
}

function test_schema_tek_urun() {
	$f = [['key' => 'p', 'type' => 'product', 'default' => 0]];
	$ctx = ['product_exists' => fn($id) => 42 === $id];
	t_eq(['p' => 42], Schema::sanitize($f, ['p' => '42'], $ctx), 'var olan ürün');
	t_eq(['p' => 0], Schema::sanitize($f, ['p' => 43], $ctx), 'silinmiş/ürün olmayan kimlik → 0');
	t_eq(['p' => 0], Schema::sanitize($f, ['p' => 'abc'], $ctx), 'sayı değil → 0');
	t_eq(['p' => 0], Schema::sanitize($f, ['p' => -3], $ctx), 'negatif → 0');
	t_eq(['p' => 0], Schema::sanitize($f, [], $ctx), 'varsayılan boş');
	t_eq(['p' => 9], Schema::sanitize($f, ['p' => 9]), 'bağlam yoksa yalnız sayı denetimi');
}

function test_schema_bilinen_tipler() {
	t_true(Schema::is_type('product'));
	t_true(Schema::is_type('product_source'));
	t_true(!Schema::is_type('eval'));
}
