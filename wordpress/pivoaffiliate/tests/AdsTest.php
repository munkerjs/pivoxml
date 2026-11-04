<?php
function test_ads_inject_basic() {
	$h = '<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>';
	list( $o, $n ) = pa_ads_inject( $h, '[AD]', 2 );
	t_eq( '<p>1</p><p>2</p>[AD]<p>3</p><p>4</p><p>5</p>', $o );
	t_eq( 1, $n );
	list( $o, $n ) = pa_ads_inject( $h, '[AD]', 1, 2 );
	t_eq( '<p>1</p>[AD]<p>2</p><p>3</p>[AD]<p>4</p><p>5</p>', $o, 'tekrar; son paragraftan sonra yok' );
	t_eq( 2, $n );
}

function test_ads_inject_skips_nested_and_end() {
	$h = '<p>a</p><blockquote><p>q1</p><p>q2</p></blockquote><ul><li><p>l</p></li></ul><p>b</p><p>c</p>';
	list( $o ) = pa_ads_inject( $h, '[AD]', 2 );
	t_eq( '<p>a</p><blockquote><p>q1</p><p>q2</p></blockquote><ul><li><p>l</p></li></ul><p>b</p>[AD]<p>c</p>', $o, 'iç içe paragraflar sayılmaz' );
	list( $o, $n ) = pa_ads_inject( '<p>tek</p>', '[AD]', 1 );
	t_eq( '<p>tek</p>', $o, 'son paragraftan sonra konmaz' );
	t_eq( 0, $n );
	list( $o, $n ) = pa_ads_inject( '<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p><p>6</p>', '[AD]', 1, 1, 2 );
	t_eq( 2, $n, 'en çok max' );
	t_eq( array( '', 0 ), pa_ads_inject( '', '[AD]', 1 ) );
}

function test_ads_client() {
	t_eq( 'ca-pub-1234567890123456', pa_ads_client( 'pub-1234567890123456' ) );
	t_eq( 'ca-pub-1234567890123456', pa_ads_client( ' ca-pub-1234567890123456 ' ) );
	t_eq( '', pa_ads_client( 'ca-pub-12"><script>' ) );
	t_eq( 'ca-pub-1234567890123456', pa_ads_client_from_code( '<ins data-ad-client="ca-pub-1234567890123456"></ins>' ) );
}

function test_code_field_sanitize() {
	$f = array( 'type' => 'code', 'lang' => 'css', 'max_len' => 100 );
	t_eq( array( true, "a\nb" ), pa_sanitize_code( $f, "a\r\nb" ), 'satır sonu birleşir' );
	list( $ok, $v ) = pa_sanitize_code( $f, "a{}</style><script>x</script>" );
	t_eq( true, $ok );
	t_eq( false, str_contains( $v, '</style' ), 'css içinde style kapanışı etkisiz' );
	list( $ok ) = pa_sanitize_code( $f, str_repeat( 'x', 101 ) );
	t_eq( false, $ok, 'uzunluk sınırı' );
	list( $ok, $v ) = pa_sanitize_code( array( 'type' => 'code', 'lang' => 'html' ), '<ins class="adsbygoogle"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script>' );
	t_eq( true, str_contains( $v, '<script>' ), 'html kodu olduğu gibi' );
}

function test_pattern_and_empty_number() {
	list( , , $invalid ) = pa_settings_apply( pa_settings_defaults(), array( 'ads.client' => 'xyz', 'measure.ga4' => 'G-ABC123' ), array() );
	t_eq( array( 'ads.client' ), $invalid );
	list( $s, $saved, $invalid ) = pa_settings_apply( pa_settings_defaults(), array( 'home.latest' => '', 'ads.client' => '' ), array() );
	t_eq( array(), $invalid, 'boş sayı ve boş kimlik geçerli' );
	t_eq( 8, $s['home']['latest'], 'boş sayı = varsayılan' );
}

function test_shortcode_product_ids() {
	t_eq( array( 12, 3, 4 ), pa_shortcode_product_ids( 'a [pa_product id="12"] b [pa_compare ids="3, 4,12"] [pa_product id=0]' ) );
	t_eq( array(), pa_shortcode_product_ids( 'yok' ) );
}
