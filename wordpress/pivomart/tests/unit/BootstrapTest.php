<?php
// Her inc/core sınıfı tema açılışında yüklenmeli (testler hepsini glob ile yükler → eksik yükleme testte görünmez; 0.2.44'te Bulk unutuldu → ürün sayfası çöktü).
function test_bootstrap_loads_every_core_class() {
	$src = (string) file_get_contents( PM_DIR . '/inc/bootstrap.php' );
	foreach ( glob( PM_DIR . '/inc/core/*.php' ) as $f ) {
		$name = basename( $f, '.php' );
		if ( 'defaults' === $name ) {
			continue; // Settings.php içinden yüklenir (veri dosyası)
		}
		t_true( str_contains( $src, "'" . $name . "'" ) || str_contains( $src, '/inc/core/' . $name . '.php' ), "bootstrap.php '{$name}' sınıfını yüklemiyor" );
	}
}
