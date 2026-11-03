<?php
use Pivomart\Videos;

function test_videos_parse_valid_and_junk() {
	$raw = json_encode( array(
		array( 'type' => 'youtube', 'id' => 'dQw4w9WgXcQ', 'title' => "  Kurulum <b>videosu</b>\n" ),
		array( 'type' => 'youtube', 'id' => 'dQw4w9WgXcQ' ),
		array( 'type' => 'youtube', 'id' => 'kisa' ),
		array( 'type' => 'file', 'url' => 'https://site.test/wp-content/uploads/2026/11/v.mp4', 'mime' => 'text/html' ),
		array( 'type' => 'file', 'url' => 'javascript:alert(1)//x.mp4' ),
		array( 'type' => 'file', 'url' => 'https://site.test/v.php' ),
		array( 'type' => 'file', 'url' => 'https://site.test/a"onerror=x.webm' ),
		array( 'type' => 'file', 'url' => 'https://site.test/b.webm' ),
		'çöp',
	) );
	$v = Videos::parse( $raw );
	t_eq( 3, count( $v ), 'geçersiz/tekrar kayıtlar atılır' );
	t_eq( array( 'type' => 'youtube', 'id' => 'dQw4w9WgXcQ', 'title' => 'Kurulum videosu' ), $v[0] );
	t_eq( 'video/mp4', $v[1]['mime'], 'tür uzantıdan, gelen mime yok sayılır' );
	t_eq( 'video/webm', $v[2]['mime'] );
	t_eq( array(), Videos::parse( 'bozuk' ) );
	t_eq( array(), Videos::parse( '' ) );
}

function test_videos_parse_limit() {
	$many = array();
	for ( $i = 0; $i < 15; $i++ ) {
		$many[] = array( 'type' => 'file', 'url' => "https://s.test/v{$i}.mp4" );
	}
	t_eq( Videos::MAX, count( Videos::parse( $many ) ) );
}

function test_videos_gallery_mode() {
	t_eq( false, Videos::show_gallery( 'multi', 1 ), 'varsayılan: tek videoda galeri yok' );
	t_eq( true, Videos::show_gallery( 'multi', 2 ) );
	t_eq( true, Videos::show_gallery( 'always', 1 ) );
	t_eq( false, Videos::show_gallery( 'always', 0 ) );
	t_eq( false, Videos::show_gallery( 'off', 5 ) );
	t_eq( true, Videos::show_gallery( 'bilinmeyen', 3 ), 'bilinmeyen değer = multi' );
}

function test_videos_thumb() {
	t_eq( 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', Videos::thumb( array( 'type' => 'youtube', 'id' => 'dQw4w9WgXcQ' ) ) );
	t_eq( '', Videos::thumb( array( 'type' => 'file', 'url' => 'https://s.test/v.mp4' ) ) );
	t_eq( '', Videos::thumb( array( 'type' => 'youtube', 'id' => '"><x' ) ) );
}
