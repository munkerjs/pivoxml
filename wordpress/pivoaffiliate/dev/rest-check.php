<?php
/**
 * Yerel geliştirme: eklentinin /pivoaffiliate uçlarını yönetici olarak çağırır (ağ/şifre yok; rest_do_request).
 * Kullanım (dev/): docker compose run --rm cli eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/rest-check.php
 *
 * @package PivoAffiliate
 */

wp_set_current_user( 1 );

$call = static function ( string $method, string $path, array $body = array() ) {
	$r = new WP_REST_Request( $method, '/velocity/v1' . $path );
	if ( $body ) {
		$r->set_header( 'content-type', 'application/json' );
		$r->set_body( wp_json_encode( $body ) );
	}
	$res = rest_do_request( $r );
	return array( $res->get_status(), $res->get_data() );
};

list( $st, $d ) = $call( 'GET', '/status' );
echo "status: $st pivoaffiliate=" . wp_json_encode( $d['pivoaffiliate'] ?? null ) . "\n";

list( $st, $d ) = $call( 'GET', '/pivoaffiliate' );
echo "GET: $st manageable=" . wp_json_encode( $d['manageable'] ?? null ) . ' anahtar=' . count( $d['text_keys'] ?? array() ) . "\n";

list( $st, $d ) = $call( 'PUT', '/pivoaffiliate/settings', array( 'values' => array( 'tokens.primary' => 'mavi' ) ) );
echo "PUT geçersiz: $st " . ( is_array( $d ) ? ( $d['message'] ?? '' ) : '' ) . "\n";

list( $st, $d ) = $call( 'PUT', '/pivoaffiliate/settings', array( 'values' => array( 'home.layout' => 'editorial', 'texts.mt_title' => 'Hazırlanıyor' ) ) );
echo "PUT: $st " . wp_json_encode( $d ) . "\n";

$pkg = array(
	'settings' => array( 'tokens.primary' => '#1f6f5c', 'tokens.accent' => '#e8590c', 'footer.about' => 'Kahve ekipmanı incelemeleri.', 'texts.mt_title' => '' ),
	'menus'    => array(
		'primary' => array( array( 'type' => 'cat', 'slug' => 'kahve-makineleri' ), array( 'type' => 'cat', 'slug' => 'el-yapimi' ), array( 'type' => 'blog', 'title' => 'Blog' ), array( 'type' => 'page', 'slug' => 'yok-boyle' ) ),
		'footer'  => array( array( 'type' => 'page', 'slug' => 'sample-page' ) ),
	),
	'front'    => array( 'home' => array( 'slug' => 'ana-sayfa', 'title' => 'Ana sayfa' ), 'blog' => array( 'slug' => 'blog', 'title' => 'Blog' ) ),
);
list( $st, $d ) = $call( 'POST', '/pivoaffiliate/apply', array( 'package' => $pkg, 'dry' => true ) );
echo "apply dry: $st " . wp_json_encode( $d ) . "\n";
list( $st, $d ) = $call( 'POST', '/pivoaffiliate/apply', array( 'package' => $pkg ) );
echo "apply: $st " . wp_json_encode( $d ) . "\n";
list( $st, $d ) = $call( 'POST', '/pivoaffiliate/apply', array( 'package' => array( 'settings' => array( 'nope' => 1 ) ) ) );
echo "apply hatalı: $st " . wp_json_encode( $d['errors'] ?? null ) . "\n";

list( $st, $d ) = $call( 'POST', '/pivoaffiliate/preview', array( 'ttl' => 600 ) );
echo "preview: $st " . ( isset( $d['url'] ) ? 'url var' : wp_json_encode( $d ) ) . "\n";
echo 'show_on_front=' . get_option( 'show_on_front' ) . ' page_for_posts=' . get_option( 'page_for_posts' ) . "\n";

// Yönetim ekranı her sekmede hatasız çizilir mi.
require_once ABSPATH . 'wp-admin/includes/template.php';
require_once PA_DIR . '/inc/admin.php';
foreach ( array_merge( array_keys( pa_settings_schema() ), array( 'texts' ) ) as $tab ) {
	$_GET['tab'] = $tab;
	ob_start();
	pa_admin_page();
	$html = (string) ob_get_clean();
	echo "admin $tab: " . strlen( $html ) . " bayt, alan " . substr_count( $html, 'name="pa[' ) . "\n";
}

// Eski alt temadan (Pivomart ayarları) geçiş — ayarlar sonra geri yüklenir.
$bak = get_option( 'pa_settings' );
delete_option( 'pa_settings' );
delete_option( 'pa_migrated' );
update_option( 'pm_settings', array( 'pa' => array( 'lang' => 'en', 'sticky' => false ), 'tokens' => array( 'primary' => '#ff0000', 'secondary' => '#00ff00' ), 'texts' => array( 'pa_buy' => 'Amazon’da incele', 'hdr_skip' => 'x' ) ) );
pa_migrate_from_pivomart();
$s = get_option( 'pa_settings' );
echo 'geçiş: ' . wp_json_encode( array( $s['lang'] ?? null, $s['product']['sticky'] ?? null, $s['tokens'] ?? null, $s['texts'] ?? null ), JSON_UNESCAPED_UNICODE ) . "\n";
update_option( 'pa_settings', $bak );
delete_option( 'pm_settings' );
pa_settings( true );
