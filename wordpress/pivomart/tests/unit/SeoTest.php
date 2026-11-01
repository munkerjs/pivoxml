<?php
use Pivomart\Seo;

function test_seo_kirpma() {
	t_eq( 'Kısa metin', Seo::clip( '<p>Kısa   <b>metin</b></p>' ), 'etiket ve boşluk temizlenir' );
	t_eq( 'A & B', Seo::clip( 'A &amp; B<script>alert(1)</script>' ), 'betik atılır, varlık çözülür' );
	$long = str_repeat( 'kelime ', 40 );
	$c    = Seo::clip( $long, 50 );
	t_true( mb_strlen( $c ) <= 50, 'sınır aşılmaz' );
	t_true( str_ends_with( $c, 'kelime…' ), 'sözcük sınırında kesilir' );
}

function test_seo_organizasyon() {
	$o = Seo::organization( array( 'unvan' => 'Acme Ltd.', 'telefon' => '0212', 'eposta' => '', 'adres' => 'İstanbul' ), array( 'name' => 'Acme', 'url' => 'https://a.test/', 'logo' => 'https://a.test/l.png', 'same_as' => array( 'https://instagram.com/acme', 'javascript:x' ) ) );
	t_eq( 'Acme Ltd.', $o['name'] );
	t_eq( 'Acme', $o['alternateName'] );
	t_eq( '0212', $o['telephone'] );
	t_true( ! isset( $o['email'] ), 'boş alan yazılmaz' );
	t_eq( array( 'https://instagram.com/acme' ), $o['sameAs'], 'yalnız https bağlantılar' );
	$o = Seo::organization( array(), array( 'name' => 'Site', 'url' => 'https://s.test/' ) );
	t_eq( 'Site', $o['name'], 'ünvan yoksa site adı' );
}
