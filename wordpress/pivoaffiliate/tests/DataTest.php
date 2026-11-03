<?php
function test_json_list() {
	t_eq( array(), pa_json_list( '' ), 'boş' );
	t_eq( array(), pa_json_list( '{bozuk' ), 'bozuk JSON' );
	t_eq( array( 'a', 'b' ), pa_json_list( '["a","b"]' ) );
	t_eq( array( 1 ), pa_json_list( array( 'x' => 1 ) ), 'dizi gelirse değerleri' );
	t_eq( array(), pa_json_list( 42 ), 'sayı' );
}

function test_clean_strings() {
	t_eq( array( 'Sessiz', 'Hızlı' ), pa_clean_strings( '["  Sessiz ", "", "Hızlı", "Sessiz", {"x":1}]' ), 'boş, tekrar, nesne atılır' );
	t_eq( 2, count( pa_clean_strings( '["a","b","c"]', 2 ) ), 'sınır' );
	t_eq( array( 'kalın' ), pa_clean_strings( '["<b>kalın</b>"]' ), 'etiket atılır' );
}

function test_clean_highlights() {
	$r = pa_clean_highlights( '[{"title":"Kahve kalitesi","tone":"positive","text":"Lezzetli."},{"title":"","text":"x"},{"title":"Gürültü","tone":"kötü"},"metin"]' );
	t_eq(
		array(
			array( 'title' => 'Kahve kalitesi', 'tone' => 'positive', 'text' => 'Lezzetli.' ),
			array( 'title' => 'Gürültü', 'tone' => 'mixed', 'text' => '' ),
		),
		$r,
		'başlıksız atılır, bilinmeyen ton mixed'
	);
}

function test_clean_specs_faq() {
	t_eq( array( array( 'name' => 'Renk', 'value' => 'Siyah' ) ), pa_clean_specs( '[{"name":"Renk","value":"Siyah"},{"name":"Boş","value":""}]' ) );
	t_eq( array( array( 'q' => 'Garanti?', 'a' => '2 yıl.' ) ), pa_clean_faq( '[{"q":"Garanti?","a":"2 yıl."},{"q":"Cevapsız"}]' ) );
}

function test_clean_videos() {
	$v = pa_clean_videos( '[{"url":"https://m.media-amazon.com/v.mp4","thumb":"http://x/t.jpg","title":"Tanıtım"},{"url":"javascript:alert(1)"},{"url":"https://x/y.m3u8"},{"url":"https://youtu.be/dQw4w9WgXcQ"}]' );
	t_eq( 3, count( $v ), 'yalnız https' );
	t_eq( 'mp4', $v[0]['kind'] );
	t_eq( '', $v[0]['thumb'], 'http kapak atılır' );
	t_eq( 'stream', $v[1]['kind'], 'm3u8 sayfada oynatılmaz' );
	t_eq( 'youtube', $v[2]['kind'] );
	t_eq( 'dQw4w9WgXcQ', $v[2]['yt'] );
	t_eq( 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', $v[2]['thumb'], 'YouTube kapağı' );
	t_eq( 'abcdefghijk', pa_youtube_id( 'https://www.youtube.com/watch?feature=x&v=abcdefghijk' ) );
	t_eq( '', pa_youtube_id( 'https://evil.com/watch?v=abcdefghijk' ) );
}

function test_clean_product_meta() {
	$d = pa_clean_product_meta( array( '_pa_verdict' => ' İyi <i>seçim</i> ', '_pa_unavailable' => '1', '_pa_click' => 'http://x', '_pa_marketplace' => 'Amazon.DE' ) );
	t_eq( 'İyi seçim', $d['verdict'] );
	t_eq( true, $d['unavailable'] );
	t_eq( '', $d['click'], 'tıklama adresi yalnız https' );
	t_eq( 'amazon.de', $d['marketplace'] );
	t_eq( array(), $d['pros'], 'eksik meta boş liste' );
}

function test_reading_minutes() {
	t_eq( 1, pa_reading_minutes( '' ) );
	t_eq( 2, pa_reading_minutes( str_repeat( 'kelime ', 201 ) ) );
}
