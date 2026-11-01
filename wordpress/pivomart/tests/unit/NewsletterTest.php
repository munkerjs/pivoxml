<?php
use Pivomart\Newsletter as N;

function test_newsletter_email() {
	t_eq( 'ali@ornek.com', N::email( '  Ali@Ornek.COM ' ), 'kırp + küçük harf' );
	t_eq( '', N::email( 'ali@ornek' ), 'alan adı uzantısı yok' );
	t_eq( '', N::email( 'ali ornek@x.com' ), 'boşluk' );
	t_eq( '', N::email( str_repeat( 'a', 181 ) . '@ornek.com' ), '190 karakterden uzun' );
}

function test_newsletter_csv_rows() {
	$rows = array(
		(object) array( 'email' => 'a@x.com', 'status' => 1, 'source' => 'kampanyalar', 'consent_at' => 1793300000, 'unsub_at' => 0 ),
		(object) array( 'email' => 'b@x.com', 'status' => 0, 'source' => 'popup:12', 'consent_at' => 1793300000, 'unsub_at' => 1793400000 ),
	);
	$out = N::csv_rows( $rows, 'Europe/Istanbul' );
	t_eq( array( 'E-posta', 'Durum', 'Kaynak', 'Onay tarihi', 'Ayrılma tarihi', 'İYS Tip', 'İYS Kaynak', 'İYS Durum', 'İYS Alıcı Tipi' ), $out[0], 'başlık' );
	t_eq( array( 'a@x.com', 'Abone', 'kampanyalar', '2026-10-29 21:53:20', '', 'EPOSTA', 'HS_WEB', 'ONAY', 'BIREYSEL' ), $out[1], 'abone satırı (İstanbul saati)' );
	t_eq( 'Ayrıldı', $out[2][1], 'ayrılan' );
	t_eq( 'RET', $out[2][7], 'İYS ret' );
	t_eq( '2026-10-31 01:40:00', $out[2][4], 'ayrılma tarihi' );
}

function test_newsletter_csv_cell_injection() {
	t_eq( "'=HYPERLINK(1)", N::cell( '=HYPERLINK(1)' ), 'formül enjeksiyonu engellenir' );
	t_eq( "'+90", N::cell( '+90' ), '+ ile başlayan' );
	t_eq( 'kampanyalar', N::cell( 'kampanyalar' ), 'normal metin' );
}

function test_newsletter_canonical() {
	t_eq( 'ali@gmail.com', N::canonical( 'A.li+1@Gmail.com' ), 'gmail: nokta ve +etiket yok sayılır' );
	t_eq( 'ali@gmail.com', N::canonical( 'ali@googlemail.com' ) );
	t_eq( 'a.li@firma.com.tr', N::canonical( 'a.li+kampanya@firma.com.tr' ), 'diğer alanlarda nokta korunur' );
	t_eq( '', N::canonical( 'gecersiz' ) );
	t_eq( '+x@site.com', N::canonical( '+x@site.com' ), 'yerel kısım boş kalırsa olduğu gibi' );
}
