<?php
use Pivomart\ContentClean as CC;

function test_clean_unwraps_builder_markup() {
	$in  = '<div class="elementor-section"><div class="elementor-widget-wrap"><div class="elementor-widget-container" style="color:red"><h2 class="elementor-heading-title">Mesafeli Satış Sözleşmesi</h2></div><div class="elementor-text-editor"><p style="x">Madde 1 <strong>Taraflar</strong></p><p>İkinci</p></div></div></div>';
	t_eq( "<h2>Mesafeli Satış Sözleşmesi</h2>\n<p>Madde 1 <strong>Taraflar</strong></p>\n<p>İkinci</p>", CC::clean( $in ), 'sarmalayıcılar ve öznitelikler gider' );
}

function test_clean_text_div_becomes_paragraph() {
	t_eq( '<p>Düz metin bloğu</p>', CC::clean( '<div class="wd-text-block">Düz metin bloğu</div>' ), 'metin taşıyan div → p' );
	t_eq( '<p>Satır <a href="https://ornek.com/x">bağlantı</a></p>', CC::clean( '<div><span class="x">Satır <a href="https://ornek.com/x" class="btn" target="_blank">bağlantı</a></span></div>' ), 'satır içi kalır' );
}

function test_clean_heading_levels() {
	t_eq( "<h2>Ana</h2>\n<h4>Alt</h4>", CC::clean( '<h1>Ana</h1><h6>Alt</h6>' ), 'h1→h2 (sayfa başlığı h1), h5/h6→h4' );
	t_eq( "<h3>Cayma hakkı nedir?</h3>\n<p>14 gün</p>", CC::clean( '<div class="elementor-tab-title"><a href="">Cayma hakkı nedir?</a></div><div class="elementor-tab-content"><p>14 gün</p></div>' ), 'akordeon başlığı → h3' );
}

function test_clean_removes_unsafe_and_duplicates() {
	$in = '<script>alert(1)</script><style>p{}</style><p onclick="x()">A</p><iframe src="https://x"></iframe><form><input name="a"></form><div class="elementor-hidden-desktop"><p>Mobil kopya</p></div><div class="elementor-tab-mobile-title">Mobil başlık</div><p><a href="javascript:alert(1)">kötü</a></p>';
	t_eq( "<p>A</p>\n<p>kötü</p>", CC::clean( $in ), 'betik/form/iframe/mobil kopya/javascript bağlantısı temizlenir' );
}

function test_clean_keeps_lists_and_tables() {
	t_eq( '<ul><li>Bir</li><li>İki</li></ul>', CC::clean( '<ul class="elementor-icon-list-items"><li class="x"><span class="elementor-icon-list-icon"><svg><path d="M0"/></svg></span><span class="t">Bir</span></li><li>İki</li></ul>' ), 'liste, ikon temizlenir' );
	t_eq( '<table><tbody><tr><td colspan="2">Hücre</td></tr></tbody></table>', CC::clean( '<table class="t" style="w"><tbody><tr><td colspan="2" style="x">Hücre</td></tr></tbody></table>' ), 'tablo' );
	t_eq( '<p>Tel: <a href="tel:+902123208482">0212 320 84 82</a></p>', CC::clean( '<p>Tel: <a href="tel:+902123208482">0212 320 84 82</a></p>' ), 'tel bağlantısı' );
}

function test_clean_drops_empty() {
	t_eq( '<p>Dolu</p>', CC::clean( '<p>&nbsp;</p><div> </div><p>Dolu</p><p><br></p>' ), 'boş paragraflar' );
}

function test_find_contacts() {
	$r = CC::contacts( '<p>Tel 0 (212) 555 11 22, e-posta eski@firma.com, IBAN TR12 0006 4000 0011 2345 6789 01</p>' );
	t_eq( array( 'eski@firma.com' ), $r['eposta'], 'e-posta' );
	t_eq( array( '0 (212) 555 11 22' ), $r['telefon'], 'telefon' );
	t_eq( array( 'TR12 0006 4000 0011 2345 6789 01' ), $r['iban'], 'iban' );
}
