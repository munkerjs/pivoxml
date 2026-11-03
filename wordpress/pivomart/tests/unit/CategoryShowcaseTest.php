<?php
use Pivomart\CategoryShowcase;

function test_kategori_vitrini_gorsel_onceligi() {
	$called = 0;
	$auto   = function () use ( &$called ) {
		++$called;
		return 77;
	};
	t_eq( 5, CategoryShowcase::image( 5, 6, 7, $auto ), 'öğenin görseli/ikonu her şeyden önce' );
	t_eq( 6, CategoryShowcase::image( 0, 6, 7, $auto ), 'görsel yoksa seçilen ürünün fotoğrafı (kategori görselinden önce)' );
	t_eq( 7, CategoryShowcase::image( 0, 0, 7, $auto ), 'ürün yok/silinmişse kategorinin kendi görseli' );
	t_eq( 0, $called, 'otomatik ürün sorgusu gerekmedikçe çalışmaz' );
	t_eq( 77, CategoryShowcase::image( 0, 0, 0, $auto ), 'hiçbiri yoksa eski davranış: otomatik ürün görseli' );
	t_eq( 0, CategoryShowcase::image( -1, 0, 0, fn() => 0 ), 'hiç görsel yok → 0 (kategori gösterilmez)' );
}

function test_kategori_vitrini_slider_ayarlari() {
	$d = CategoryShowcase::slider( array() );
	t_eq( array( 'lg' => 6, 'md' => 4, 'sm' => 3, 'auto' => 0, 'arrows' => true, 'dots' => false, 'loop' => true ), $d, 'varsayılanlar (eski düzenlerde alan yok)' );
	$s = CategoryShowcase::slider( array( 'per_lg' => 99, 'per_md' => 0, 'per_sm' => '2', 'autoplay' => true, 'autoplay_delay' => 1, 'arrows' => false, 'dots' => true, 'loop' => false ) );
	t_eq( array( 'lg' => 10, 'md' => 1, 'sm' => 2, 'auto' => 2000, 'arrows' => false, 'dots' => true, 'loop' => false ), $s, 'sınırlar + otomatik geçiş en az 2 sn' );
	t_eq( 7500, CategoryShowcase::slider( array( 'autoplay' => true, 'autoplay_delay' => 7.5 ) )['auto'], 'ondalık saniye' );
	t_eq( 20000, CategoryShowcase::slider( array( 'autoplay' => true, 'autoplay_delay' => 600 ) )['auto'], 'en çok 20 sn' );
	t_eq( 0, CategoryShowcase::slider( array( 'autoplay' => false, 'autoplay_delay' => 3 ) )['auto'], 'kapalıysa 0' );
}

function test_kategori_vitrini_manifest_geri_uyumlu() {
	$m = json_decode( (string) file_get_contents( PM_DIR . '/components/category-showcase/component.json' ), true );
	t_eq( array( 'circle', 'box', 'chips', 'slider' ), array_column( $m['variants'], 'id' ), 'eski varyantlar aynı sırada, slider sonda (varsayılan varyant değişmez)' );
	$p = Pivomart\Schema::sanitize( $m['fields'], array( 'title' => 'X', 'items' => array( array( 'term' => 3, 'image' => 0 ) ) ), array() );
	t_eq( 0, $p['items'][0]['img_product'], 'eski satırda "görsel için ürün" boş' );
	t_eq( 'circle', $p['look'], 'slider öğe görünümü varsayılanı' );
	t_eq( true, $p['arrows'] && $p['loop'] && ! $p['dots'] && ! $p['autoplay'], 'slider aç/kapa varsayılanları' );
	t_eq( array( 'lg' => 6, 'md' => 4, 'sm' => 3 ), array_intersect_key( CategoryShowcase::slider( $p ), array_flip( array( 'lg', 'md', 'sm' ) ) ), 'manifest varsayılanları = çekirdek varsayılanları' );
}
