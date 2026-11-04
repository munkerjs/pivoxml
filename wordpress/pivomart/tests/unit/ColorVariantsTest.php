<?php
use Pivomart\ColorVariants;

function cv_p( int $id, string $name, string $brand = 'Kraf', array $cats = array( 10 ) ): array {
	return array( 'id' => $id, 'name' => $name, 'brand' => $brand, 'cats' => $cats );
}

function test_color_variants_kraf_family() {
	$g = ColorVariants::groups(
		array(
			cv_p( 1, 'Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Mavi' ),
			cv_p( 2, 'Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Yeşil' ),
			cv_p( 3, 'Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Kırmızı' ),
			cv_p( 4, 'Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Siyah' ),
			cv_p( 5, 'Kraf Beyaz Tahta Kalemi Kartuşlu 776 Siyah' ),
			cv_p( 6, 'Kraf Beyaz Tahta Kalemi Yedek Kartuş 776r Mavi' ),
			cv_p( 7, 'Lacco Kod:220 Tahta Kalemi Siyah', 'Lacco' ),
		)
	);
	t_eq( array( 1, 2, 3, 4 ), array_keys( $g ), '770 ailesi; 776 ve Lacco dışarıda' );
	t_eq( $g[1]['group'], $g[4]['group'], 'aynı aile' );
	t_eq( 'Kırmızı', $g[3]['color'] );
	t_eq( 'Mavi', $g[1]['color'], '"Beyaz Tahta" renk sayılmaz, renk sondaki' );
}

function test_color_variants_strict_rules() {
	// İki kelime farkı → aile değil.
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kraf Kalem 770 Mavi' ), cv_p( 2, 'Kraf Kalem 771 Kırmızı' ) ) ), 'model farkı' );
	// Farklı marka.
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kalem 770 Mavi', 'Kraf' ), cv_p( 2, 'Kalem 770 Kırmızı', 'Pensan' ) ) ), 'marka farkı' );
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kalem 770 Mavi', 'Kraf' ), cv_p( 2, 'Kalem 770 Kırmızı', '' ) ) ), 'biri markasız' );
	// Ortak kategori yok.
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kraf Kalem 770 Mavi', 'Kraf', array( 1 ) ), cv_p( 2, 'Kraf Kalem 770 Kırmızı', 'Kraf', array( 2 ) ) ) ), 'kategori farkı' );
	// Renk dışında tek kelime.
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kalem Mavi' ), cv_p( 2, 'Kalem Kırmızı' ) ) ), 'çok kısa ad' );
	// Renk olmayan fark.
	t_eq( array(), ColorVariants::groups( array( cv_p( 1, 'Kraf Kalem 770 Mavi' ), cv_p( 2, 'Kraf Kalem 770 Mat' ) ) ), 'mat renk değil' );
}

function test_color_variants_duplicates_and_ambiguity() {
	// Aynı renkten iki ürün: o renk atılır, kalan iki renk aile olur.
	$g = ColorVariants::groups( array( cv_p( 1, 'Kraf Kalem 770 Mavi' ), cv_p( 2, 'Kraf Kalem 770 Mavi' ), cv_p( 3, 'Kraf Kalem 770 Siyah' ), cv_p( 4, 'Kraf Kalem 770 Yeşil' ) ) );
	t_eq( array( 3, 4 ), array_keys( $g ), 'çift Mavi atıldı' );
	// İki renkli ad, iki yönde eşi var → belirsiz, girmez.
	$g = ColorVariants::groups(
		array(
			cv_p( 1, 'Kraf Mavi Kalem Kırmızı Uç' ),
			cv_p( 2, 'Kraf Yeşil Kalem Kırmızı Uç' ),
			cv_p( 3, 'Kraf Mavi Kalem Siyah Uç' ),
		)
	);
	t_eq( array(), $g, 'ürün 1 iki aileye düşüyor → aileler ikiye inmez, boş' );
}

function test_color_variants_shades_and_case() {
	$g = ColorVariants::groups( array( cv_p( 1, 'Kraf Dosya A4 Açık Mavi' ), cv_p( 2, 'KRAF DOSYA A4 KOYU MAVİ' ), cv_p( 3, 'Kraf Dosya A4 Siyah-Kırmızı' ) ) );
	t_eq( 3, count( $g ), 'tonlu + bileşik + büyük harf' );
	t_eq( 'Koyu Mavi', $g[2]['color'] );
	t_eq( 'Siyah-Kırmızı', $g[3]['color'] );
	t_eq( 'Fıstık Yeşili', ColorVariants::groups( array( cv_p( 1, 'Kraf Klasör Geniş Fıstık Yeşili' ), cv_p( 2, 'Kraf Klasör Geniş Lacivert' ) ) )[1]['color'] );
	t_eq( array(), ColorVariants::candidates( 'Siyah Beyaz Lazer Yazıcı' ), 'siyah-beyaz baskı renk değil' );
	t_eq( array(), ColorVariants::candidates( 'Yeşil Çay 20 Poşet' ), 'yeşil çay' );
}

function test_color_variants_swatch() {
	t_eq( array( '#1f5fd1' ), ColorVariants::swatch( 'Mavi' ) );
	t_eq( array( '#1f1f1f', '#d92b2b' ), ColorVariants::swatch( 'Siyah-Kırmızı' ), 'bileşik iki parça' );
	t_eq( array( '#93c83e' ), ColorVariants::swatch( 'Fıstık Yeşili' ) );
	t_eq( 1, count( ColorVariants::swatch( 'Açık Mavi' ) ), 'tonlu renk karışımı' );
	t_true( ColorVariants::swatch( 'Açık Mavi' )[0] !== '#1f5fd1', 'açık ton farklı' );
	t_eq( array(), ColorVariants::swatch( 'Mat' ), 'bilinmeyen' );
}

function test_color_variants_manual_overrides() {
	$m = static fn( $g, $c = '', $h = '' ) => array( 'group' => $g, 'color' => $c, 'hex' => $h );
	$p = static fn( $id, $name, $manual = null ) => cv_p( $id, $name ) + array( 'manual' => $manual );
	$r = ColorVariants::resolve(
		array(
			$p( 1, 'Kraf Kalem 770 Mavi', $m( 'g1', 'Lacivert', '#1c2a5c' ) ),
			$p( 2, 'Kraf Defter Spiralli', $m( 'g1', 'Kırmızı' ) ),          // adı farklı ama elle aynı grup
			$p( 3, 'Kraf Kalem 770 Yeşil' ),                                 // otomatik: eşi 4
			$p( 4, 'Kraf Kalem 770 Siyah' ),
			$p( 5, 'Kraf Kalem 770 Sarı', $m( 'none' ) ),                    // katma
			$p( 6, 'Kraf Kalem 770 Beyaz', $m( 'g9', 'Beyaz' ) ),            // eşi bu sitede yok → hiç
		)
	);
	t_eq( array( 3, 4, 1, 2 ), array_keys( $r ), 'otomatik 3-4, elle 1-2; 5 ve 6 yok' );
	t_eq( $r[1]['group'], $r[2]['group'] );
	t_eq( 'Lacivert', $r[1]['color'] );
	t_eq( '#1c2a5c', $r[1]['hex'] );
	t_eq( '', $r[2]['hex'] );
	t_true( $r[3]['group'] !== $r[1]['group'] );
	t_eq( '', ColorVariants::hex( 'red' ) );
}
