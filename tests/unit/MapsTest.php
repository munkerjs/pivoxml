<?php
use Pivomart\Maps;

function test_maps_coords() {
	t_eq( array( 41.0459, 28.9592 ), Maps::coords( '41.0459, 28.9592' ) );
	t_eq( array( 41.0459, 28.9592 ), Maps::coords( ' 41.0459;28.9592 ' ) );
	t_eq( null, Maps::coords( '91, 28' ), 'enlem sınırı' );
	t_eq( null, Maps::coords( 'Perpa' ) );
}

function test_maps_link() {
	t_eq( array( 'embed' => 'https://www.google.com/maps/embed?pb=!1m18!2m3' ), Maps::link( 'https://www.google.com/maps/embed?pb=!1m18!2m3' ) );
	t_eq( array( 'coords' => array( 41.0681, 28.9686 ) ), Maps::link( 'https://www.google.com/maps/place/Perpa/@41.0681,28.9686,17z/data=!3m1' ) );
	t_eq( array( 'coords' => array( 41.0604754, 28.9707633 ) ), Maps::link( 'https://www.google.com/maps/place/Lider+K%C4%B1rtasiye/@41.0603,28.9702,17z/data=!4m7!3m6!1s0x14ca:0x8dd!8m2!3d41.0604754!4d28.9707633!16s' ), 'işletme noktası (!3d!4d) görünüm merkezinden (@) önce' );
	t_eq( null, Maps::link( 'https://maps.app.goo.gl/abc' ), 'kısa bağlantı çözülemez' );
	t_eq( null, Maps::link( 'https://evil.example/maps/embed?pb=1' ), 'yalnız google alan adı' );
	t_eq( null, Maps::link( 'javascript:alert(1)' ) );
}

function test_maps_build() {
	$a = 'Perpa Tic. Merkezi Şişli';
	$r = Maps::build( 'address', $a, '', '', '', 16 );
	t_eq( 'https://maps.google.com/maps?q=' . rawurlencode( $a ) . '&z=16&hl=tr&output=embed', $r['src'] );
	t_true( false !== strpos( Maps::build( 'query', $a, 'Perpa Ticaret Merkezi', '', '', 15 )['src'], rawurlencode( 'Perpa Ticaret Merkezi' ) ) );
	t_true( false !== strpos( Maps::build( 'coords', $a, '', '41.0681,28.9686', '', 18 )['src'], 'q=41.0681%2C28.9686&z=18' ) );
	t_true( false !== strpos( Maps::build( 'coords', $a, '', 'bozuk', '', 16 )['src'], rawurlencode( $a ) ), 'geçersiz koordinat → adres' );
	t_eq( 'https://www.google.com/maps/embed?pb=x', Maps::build( 'link', $a, '', '', 'https://www.google.com/maps/embed?pb=x', 16 )['src'] );
	t_true( false !== strpos( Maps::build( 'address', $a, '', '', '', 40 )['src'], '&z=21' ), 'yakınlaştırma sınırı' );
	t_eq( null, Maps::build( 'address', '', '', '', '', 16 ) );
}
