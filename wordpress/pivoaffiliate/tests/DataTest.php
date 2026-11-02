<?php
function test_json_list() {
	t_eq( array(), pa_json_list( '' ), 'boş' );
	t_eq( array(), pa_json_list( '{bozuk' ), 'bozuk JSON' );
	t_eq( array( 'a', 'b' ), pa_json_list( '["a","b"]' ) );
	t_eq( array( 1 ), pa_json_list( array( 'x' => 1 ) ), 'dizi gelirse değerleri' );
	t_eq( array(), pa_json_list( 42 ), 'sayı' );
}

function test_clean_strings() {
	t_eq( array( 'Sessiz', 'Hızlı' ), pa_clean_strings( '["  Sessiz ", "", "Hızlı", "Sessiz", {"x":1}]' ), 'boş, tekrar, nesne atılır; boşluk kırpılır' );
	t_eq( 2, count( pa_clean_strings( '["a","b","c"]', 2 ) ), 'sınır' );
}

function test_clean_highlights() {
	$r = pa_clean_highlights( '[{"title":"Kahve kalitesi","tone":"positive","text":"Lezzetli."},{"title":"","text":"x"},{"title":"Gürültü","tone":"kötü"},"metin"]' );
	t_eq( array(
		array( 'title' => 'Kahve kalitesi', 'tone' => 'positive', 'text' => 'Lezzetli.' ),
		array( 'title' => 'Gürültü', 'tone' => 'mixed', 'text' => '' ),
	), $r, 'başlıksız atılır, bilinmeyen ton mixed' );
}

function test_text_keys_include_unavailable() {
	t_eq( true, isset( pa_text_keys()['pa_unavailable'] ) );
}

function test_clean_specs_videos_faq() {
	t_eq( array( array( 'name' => 'Renk', 'value' => 'Siyah' ) ), pa_clean_specs( '[{"name":"Renk","value":"Siyah"},{"name":"Boş","value":""}]' ) );
	$v = pa_clean_videos( '[{"url":"https://m.media-amazon.com/v.mp4","thumb":"http://x/t.jpg","title":"Tanıtım"},{"url":"javascript:alert(1)"},{"url":"https://x/y.m3u8"}]' );
	t_eq( 2, count( $v ), 'yalnız https' );
	t_eq( true, $v[0]['mp4'] );
	t_eq( '', $v[0]['thumb'], 'http kapak atılır' );
	t_eq( false, $v[1]['mp4'], 'm3u8 mp4 değil' );
	t_eq( array( array( 'q' => 'Garanti?', 'a' => '2 yıl.' ) ), pa_clean_faq( '[{"q":"Garanti?","a":"2 yıl."},{"q":"Cevapsız"}]' ) );
}
