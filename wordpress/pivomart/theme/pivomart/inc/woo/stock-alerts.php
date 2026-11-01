<?php
/**
 * "Stoğa girince haber ver" — KVKK açık rızalı, kişisel veri asgari ve süreli (spec 5A.3, 9).
 * Kayıt REST ile (aynı kaynak + bal küpü + hız sınırı); ürün stoğa girince WP-Cron ile e-posta; gönderim sonrası silinir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

// Varsayılan rıza metni; panelden değiştirilebilir (Pivomart → Metinler → stock_consent). Gösterilen ve kayda yazılan
// metin her zaman pm_alert_consent()'ten gelir (ikisi aynı olsun).
const PM_ALERT_CONSENT = 'Bu ürün stoğa girdiğinde e-posta ile bilgilendirilmeyi kabul ediyorum. E-posta adresim yalnız bu bildirim için kullanılır ve bildirimden sonra silinir.';

/** Formda gösterilen ve kayıtla saklanan açık rıza metni (boş bırakılırsa varsayılan; sütun 255 karakter). */
function pm_alert_consent(): string {
	$t = function_exists( 'pm_txt' ) ? trim( pm_txt( 'stock_consent' ) ) : '';
	return mb_substr( '' !== $t ? $t : PM_ALERT_CONSENT, 0, 255 );
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'pivomart/v1',
			'/stock-alert',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true', // Misafir kullanılabilir; korumalar aşağıda (aynı kaynak, bal küpü, hız sınırı).
				'callback'            => 'pm_stock_alert_create',
				'args'                => array(
					'product' => array( 'type' => 'integer', 'required' => true ),
					'email'   => array( 'type' => 'string', 'required' => true ),
					'consent' => array( 'type' => 'boolean', 'required' => true ),
				),
			)
		);
	}
);

function pm_stock_alert_create( WP_REST_Request $r ) {
	// Önbellekli sayfalarda misafir nonce'u bayatlayabilir ve misafir için koruma sağlamaz; bunun yerine aynı kaynak
	// denetimi + bal küpü + IP başına hız sınırı.
	if ( ! pm_same_origin() ) {
		return new WP_Error( 'pm_origin', pm_txt( 'stock_err_origin' ), array( 'status' => 403 ) );
	}
	if ( '' !== (string) $r->get_param( 'website' ) ) { // bal küpü
		return rest_ensure_response( array( 'ok' => true ) );
	}
	$ip  = substr( preg_replace( '/[^0-9a-f:.]/i', '', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) ), 0, 45 ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$key = 'pm_sa_' . md5( $ip );
	$n   = (int) get_transient( $key );
	if ( $n >= 10 ) {
		return new WP_Error( 'pm_rate', pm_txt( 'stock_err_rate' ), array( 'status' => 429 ) );
	}
	set_transient( $key, $n + 1, HOUR_IN_SECONDS );
	$email = sanitize_email( (string) $r->get_param( 'email' ) );
	$p     = wc_get_product( (int) $r->get_param( 'product' ) );
	if ( ! $email || ! is_email( $email ) ) {
		return new WP_Error( 'pm_email', pm_txt( 'stock_err_email' ), array( 'status' => 400 ) );
	}
	if ( true !== $r->get_param( 'consent' ) ) {
		return new WP_Error( 'pm_consent', pm_txt( 'stock_err_consent' ), array( 'status' => 400 ) );
	}
	if ( ! $p || 'publish' !== $p->get_status() || $p->is_in_stock() ) {
		return new WP_Error( 'pm_product', pm_txt( 'stock_err_product' ), array( 'status' => 400 ) );
	}
	global $wpdb;
	$wpdb->replace( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prefix . 'pm_stock_alerts',
		array(
			'product_id'   => $p->get_id(),
			'email'        => strtolower( $email ),
			'consent_text' => pm_alert_consent(),
			'consent_at'   => time(),
			'token'        => wp_generate_password( 32, false ),
			'created'      => time(),
		),
		array( '%d', '%s', '%s', '%d', '%s', '%d' )
	);
	return rest_ensure_response( array( 'ok' => true, 'message' => pm_txt( 'stock_ok' ) ) );
}

// Stoğa girince kuyruğa al.
add_action(
	'woocommerce_product_set_stock_status',
	static function ( $product_id, $status ) {
		if ( 'instock' === $status && ! wp_next_scheduled( 'pm_send_stock_alerts', array( (int) $product_id ) ) ) {
			wp_schedule_single_event( time() + 60, 'pm_send_stock_alerts', array( (int) $product_id ) );
		}
	},
	10,
	2
);

add_action(
	'pm_send_stock_alerts',
	static function ( $product_id ) {
		global $wpdb;
		$p = wc_get_product( (int) $product_id );
		if ( ! $p || ! $p->is_in_stock() ) {
			return;
		}
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, email, token FROM {$wpdb->prefix}pm_stock_alerts WHERE product_id = %d LIMIT 200", $p->get_id() ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$site = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
		foreach ( (array) $rows as $row ) {
			$body = pm_txt(
				'stock_mail_body',
				array(
					'urun'  => $p->get_name(),
					'link'  => $p->get_permalink(),
					'iptal' => add_query_arg( 'pm_unsub', $row->token, home_url( '/' ) ),
					'site'  => $site,
				)
			);
			wp_mail( $row->email, pm_txt( 'stock_mail_subject', array( 'urun' => $p->get_name() ) ), $body );
			$wpdb->delete( $wpdb->prefix . 'pm_stock_alerts', array( 'id' => (int) $row->id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
	}
);

// İptal bağlantısı.
add_action(
	'template_redirect',
	static function () {
		if ( empty( $_GET['pm_unsub'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		global $wpdb;
		$token = preg_replace( '/[^A-Za-z0-9]/', '', (string) wp_unslash( $_GET['pm_unsub'] ) ); // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
		if ( 32 === strlen( $token ) ) {
			$wpdb->delete( $wpdb->prefix . 'pm_stock_alerts', array( 'token' => $token ), array( '%s' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
		wp_die( esc_html( pm_txt( 'stock_unsub_done' ) ), esc_html( get_bloginfo( 'name' ) ), array( 'response' => 200 ) );
	}
);

// 180 günden eski kayıtları sil.
add_action(
	'init',
	static function () {
		if ( ! wp_next_scheduled( 'pm_daily_cleanup' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'pm_daily_cleanup' );
		}
	}
);
add_action(
	'pm_daily_cleanup',
	static function () {
		global $wpdb;
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}pm_stock_alerts WHERE created < %d", time() - 180 * DAY_IN_SECONDS ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	}
);
