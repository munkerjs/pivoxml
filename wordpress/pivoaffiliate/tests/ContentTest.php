<?php
function test_slug() {
	t_eq( 'tasarim-ve-kurulum', pa_slug( 'Tasarım ve kurulum' ) );
	t_eq( 'ozellikler-sss', pa_slug( 'Özellikler & SSS!' ) );
	t_eq( '', pa_slug( '???' ) );
}

function test_toc_build() {
	$r = pa_toc_build( '<p>x</p><h2>Tasarım</h2><p>a</p><h2 class="k">Lezzet &amp; aroma</h2><h2 id="var">Sonuç</h2><h2>Tasarım</h2>' );
	t_eq(
		array(
			array( 'id' => 'tasarim', 'text' => 'Tasarım' ),
			array( 'id' => 'lezzet-aroma', 'text' => 'Lezzet & aroma' ),
			array( 'id' => 'var', 'text' => 'Sonuç' ),
			array( 'id' => 'tasarim-2', 'text' => 'Tasarım' ),
		),
		$r['toc']
	);
	t_eq( true, str_contains( $r['html'], '<h2 class="k" id="lezzet-aroma">' ), 'id eklenir, öznitelik korunur' );
	t_eq( array(), pa_toc_build( '<h2>A</h2><h2>B</h2>' )['toc'], '3 başlıktan azsa içindekiler yok' );
	t_eq( true, str_contains( pa_toc_build( '<h2>"x"</h2>', 1 )['html'], 'id="x"' ), 'kaçış' );
}

function test_compare_rows() {
	$items = array(
		array( 'id' => 1, 'specs' => array( array( 'name' => 'Kapasite', 'value' => '1,3 L' ), array( 'name' => 'Güç', 'value' => '1000 W' ), array( 'name' => 'Renk', 'value' => 'Siyah' ) ) ),
		array( 'id' => 2, 'specs' => array( array( 'name' => 'güç:', 'value' => '900 W' ), array( 'name' => 'Renk', 'value' => 'Beyaz' ) ) ),
		array( 'id' => 3, 'specs' => array( array( 'name' => 'Güç', 'value' => '1200 W' ) ) ),
	);
	$rows = pa_compare_rows( $items );
	t_eq( array( 'Güç', 'Renk' ), array_column( $rows, 'name' ), 'ortak özellikler, çok paylaşılan önce; yalnız bu üründe olan atılır' );
	t_eq( array( 1 => '1000 W', 2 => '900 W', 3 => '1200 W' ), $rows[0]['values'] );
	t_eq( array( 1 => 'Siyah', 2 => 'Beyaz', 3 => '' ), $rows[1]['values'] );
	t_eq( array(), pa_compare_rows( array( $items[0] ) ), 'tek ürün' );
	t_eq( 1, count( pa_compare_rows( $items, 1 ) ) );
}

function test_clip() {
	t_eq( 'Kısa metin', pa_clip( '<p>Kısa  metin</p>' ) );
	$c = pa_clip( str_repeat( 'kelime ', 60 ), 50 );
	t_eq( true, mb_strlen( $c ) <= 50 );
	t_eq( true, str_ends_with( $c, '…' ) );
}

function test_jsonld() {
	$j = pa_jsonld_review( array( 'url' => 'https://s/p', 'headline' => 'Ürün', 'images' => array( 'https://s/i.jpg', '' ), 'site' => 'Site', 'product' => array( 'name' => 'Ürün', 'brand' => 'Philips' ), 'published' => '2026-11-03' ) );
	t_eq( 'Article', $j['@type'] );
	t_eq( 'Product', $j['about']['@type'] );
	t_eq( array( '@type' => 'Brand', 'name' => 'Philips' ), $j['about']['brand'] );
	t_eq( false, isset( $j['about']['offers'] ) || isset( $j['about']['aggregateRating'] ) || isset( $j['about']['review'] ), 'güvenli mod: fiyat/puan yok' );
	t_eq( array( 'https://s/i.jpg' ), $j['image'] );
	t_eq( false, isset( $j['dateModified'] ), 'boş alan yazılmaz' );
	t_eq( array(), pa_jsonld_faq( array() ) );
	t_eq( 'Question', pa_jsonld_faq( array( array( 'q' => 'S', 'a' => 'C' ) ) )['mainEntity'][0]['@type'] );
	$b = pa_jsonld_breadcrumbs( array( array( 'Ana sayfa', 'https://s/' ), array( 'Ürün', '' ) ) );
	t_eq( array( '@type' => 'ListItem', 'position' => 2, 'name' => 'Ürün' ), $b['itemListElement'][1] );
}

function test_prose_procon() {
	$src = "<h2 id=\"pros-cons\">Pros / Cons</h2>\n<p><strong>Pros</strong></p>\n<ul><li>a</li></ul>\n<p><strong>Cons</strong></p>\n<ul><li>b</li></ul>\n<p>son</p>";
	$out = pa_prose_procon( $src );
	t_eq( true, str_contains( $out, '<div class="pa-procon__c pa-procon__c--pro"><p class="pa-procon__t">Pros</p><ul><li>a</li></ul></div>' ), 'artılar kutusu' );
	t_eq( true, str_contains( $out, '<p class="pa-procon__t">Cons</p><ul><li>b</li></ul></div></div>' ), 'eksiler kutusu' );
	t_eq( true, str_contains( $out, '<h2 id="pros-cons">Pros / Cons</h2>' ), 'başlık ve içindekiler kimliği kalır' );
	t_eq( true, str_contains( $out, '<p>son</p>' ), 'sonraki metin kalır' );
	t_eq( true, str_contains( pa_prose_procon( '<h2>Artılar / Eksiler</h2><p><strong>Artılar</strong></p><ul><li>x</li></ul><p><strong>Eksiler</strong></p><ul><li>y</li></ul>' ), 'pa-procon' ), 'dil bağımsız' );
	$other = '<h2>A / B</h2><p><strong>C</strong></p><ul><li>x</li></ul><p><strong>B</strong></p><ul><li>y</li></ul>';
	t_eq( $other, pa_prose_procon( $other ), 'etiket başlıkla uyuşmazsa dokunulmaz' );
	$plain = '<h2>Giriş</h2><p>a / b</p>';
	t_eq( $plain, pa_prose_procon( $plain ), 'düz metin aynen' );
}
