<?php
/**
 * Kurucu kataloğu (WordPress'siz): şablonlar (presets/*), yerleştirilebilir bileşenler (components/*) ve ikonlar → JSON.
 * PivoXML paneli Mağaza Kurucu planını siteye dokunmadan bununla kurar (sitedeki GET /pivomart/presets ile aynı biçim).
 * Kullanım: php dev/bin/catalog.php > çıktı.json   (scripts/build-pivomart.sh çağırır)
 */
$dir   = dirname( __DIR__, 2 ) . '/theme/pivomart';
$json  = static fn( string $f ) => is_file( $f ) ? (array) json_decode( (string) file_get_contents( $f ), true ) : array();
$style = (string) file_get_contents( $dir . '/style.css' );
preg_match( '/Version:\s*([0-9.]+)/', $style, $m );
$presets = array();
foreach ( glob( $dir . '/presets/*/settings.json' ) ?: array() as $f ) {
	$d    = dirname( $f );
	$name = basename( $d );
	$id   = 0 === strpos( $name, 'demo-' ) ? substr( $name, 5 ) : $name;
	$meta = $json( $d . '/demo.json' );
	$lay  = array();
	foreach ( array( 'home', 'footer' ) as $slot ) {
		if ( is_file( $d . '/layouts/' . $slot . '.json' ) ) {
			$lay[ $slot ] = $json( $d . '/layouts/' . $slot . '.json' );
		}
	}
	$presets[] = array(
		'id'       => $id,
		'title'    => (string) ( $meta['title'] ?? ( 'lider' === $id ? 'Lider yapısı (kırtasiye, çok kategorili)' : $id ) ),
		'text'     => (string) ( $meta['text'] ?? '' ),
		'order'    => (int) ( $meta['order'] ?? 50 ),
		'settings' => $json( $f ),
		'layouts'  => (object) $lay,
	);
}
usort( $presets, static fn( $a, $b ) => $a['order'] <=> $b['order'] );
$components = array();
foreach ( glob( $dir . '/components/*/component.json' ) ?: array() as $f ) {
	$c = $json( $f );
	if ( empty( $c['id'] ) || in_array( $c['category'] ?? '', array( 'system', 'header' ), true ) ) {
		continue;
	}
	$components[] = array(
		'id'       => (string) $c['id'],
		'title'    => (string) ( $c['title'] ?? $c['id'] ),
		'category' => (string) ( $c['category'] ?? '' ),
		'variants' => array_values( array_map( static fn( $v ) => (string) $v['id'], (array) ( $c['variants'] ?? array() ) ) ),
		'fields'   => (array) ( $c['fields'] ?? array() ),
	);
}
usort( $components, static fn( $a, $b ) => strcmp( $a['id'], $b['id'] ) );
preg_match_all( '/<symbol id="([a-z0-9-]+)"/', (string) file_get_contents( $dir . '/assets/icons.svg' ), $ic );
echo json_encode( array( 'version' => $m[1] ?? '', 'presets' => $presets, 'components' => $components, 'icons' => $ic[1] ), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . "\n";
