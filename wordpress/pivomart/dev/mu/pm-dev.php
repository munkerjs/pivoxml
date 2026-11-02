<?php
/**
 * Plugin Name: Pivomart yerel geliştirme ayarları
 * Description: Yalnız yerel Docker ortamı. E-posta gönderimini ve dış HTTP isteklerini engeller.
 */
defined( 'ABSPATH' ) || exit;
if ( 'local' !== wp_get_environment_type() ) {
	return;
}
// Yerelde hiçbir e-posta gerçekten gönderilmez.
add_filter( 'pre_wp_mail', '__return_false' );
// Güncelleme kontrolü vb. dış istekleri engelle (ölçümler tutarlı, ağ yok). WP-CLI (eklenti kurulumu) hariç.
add_filter( 'pre_http_request', static function ( $pre, $args, $url ) {
	if ( defined( 'WP_CLI' ) && WP_CLI ) {
		return $pre;
	}
	$host = wp_parse_url( $url, PHP_URL_HOST );
	// Amazon görsel CDN'i: PivoAffiliate yayın testinde WooCommerce ürün görsellerini indirir (yalnız okuma).
	if ( in_array( $host, array( 'localhost', '127.0.0.1', 'm.media-amazon.com', 'images-na.ssl-images-amazon.com' ), true ) ) {
		return $pre;
	}
	return new WP_Error( 'pm_dev_blocked', 'Yerel ortamda dış istek kapalı: ' . $host );
}, 10, 3 );
add_filter( 'automatic_updater_disabled', '__return_true' );
