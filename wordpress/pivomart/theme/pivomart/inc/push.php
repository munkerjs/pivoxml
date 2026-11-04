<?php
/**
 * Uygulama (PWA) + tarayıcı bildirimleri (Web Push) — dış servis yok, Pivomart → Bildirimler ve uygulama.
 *
 *  - /manifest.webmanifest, /pm-sw.js (servis çalışanı, kök kapsam), ?pm_offline=1 (bağlantı yok sayfası)
 *  - Servis çalışanı sayfa önbelleklemez (fiyat/stok/sepet her zaman güncel); yalnız tema dosyaları ve
 *    çevrimdışı sayfa saklanır. Bildirim gelince gösterir, tıklanınca sayfayı açar ve tıklamayı sayar.
 *  - Abonelik: REST pivomart/v1/push/subscribe (aynı kaynak + hız sınırı + yalnız bilinen push servisleri).
 *  - Gönderim: arka planda (WP-Cron) 100'erli gruplar; 404/410 dönen abonelik silinir.
 *  - VAPID anahtarları ilk gerektiğinde üretilir (pm_push_vapid, otomatik yüklenmez).
 *
 * @package Pivomart
 */

use Pivomart\Settings;
use Pivomart\WebPush;

defined( 'ABSPATH' ) || exit;

const PM_PUSH_BATCH = 100;

function pm_push_on(): bool {
	return (bool) Settings::get( 'push.enabled', false ) && pm_is_secure();
}

function pm_pwa_on(): bool {
	return (bool) Settings::get( 'push.pwa', true );
}

/** Servis çalışanı ve bildirim yalnız https'te (yerel geliştirmede localhost hariç) çalışır. */
function pm_is_secure(): bool {
	$host = (string) wp_parse_url( home_url(), PHP_URL_HOST );
	return is_ssl() || 'https' === wp_parse_url( home_url(), PHP_URL_SCHEME ) || in_array( $host, array( 'localhost', '127.0.0.1' ), true );
}

/** VAPID anahtarları (ilk çağrıda üretilir). */
function pm_push_vapid(): array {
	$v = get_option( 'pm_push_vapid' );
	if ( ! is_array( $v ) || empty( $v['public'] ) || empty( $v['private'] ) ) {
		$v = WebPush::keys();
		update_option( 'pm_push_vapid', $v, false );
	}
	$v['subject'] = 'mailto:' . ( (string) Settings::get( 'facts.eposta', '' ) ?: get_option( 'admin_email' ) );
	return $v;
}

/** Uygulama simgesi (kare): ayardaki görsel ya da site simgesi. */
function pm_pwa_icon( int $size ): string {
	$id = (int) Settings::get( 'push.icon', 0 );
	if ( $id ) {
		$src = wp_get_attachment_image_src( $id, array( $size, $size ) );
		return $src ? (string) $src[0] : '';
	}
	return (string) get_site_icon_url( $size );
}

/* ───────────── Adresler: manifest, servis çalışanı, çevrimdışı ───────────── */

add_action(
	'init',
	static function () {
		add_rewrite_rule( '^pm-sw\.js$', 'index.php?pm_sw=1', 'top' );
		add_rewrite_rule( '^manifest\.webmanifest$', 'index.php?pm_manifest=1', 'top' );
		// Yalnız tema gerçekten etkinken (Canlı önizlemede değil): önizleme canlı sitenin adres kurallarını değiştirmesin.
		if ( 'push1' !== get_option( 'pm_rw_push' ) && get_option( 'stylesheet' ) === get_stylesheet() ) {
			update_option( 'pm_rw_push', 'push1', true );
			add_action( 'shutdown', 'flush_rewrite_rules' );
		}
	}
);
add_filter( 'query_vars', static fn( $v ) => array_merge( $v, array( 'pm_sw', 'pm_manifest' ) ) );

add_action(
	'parse_request',
	static function ( $wp ) {
		$sw  = ! empty( $wp->query_vars['pm_sw'] );
		$man = ! empty( $wp->query_vars['pm_manifest'] );
		$off = isset( $_GET['pm_offline'] ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $sw && ! $man && ! $off ) {
			return;
		}
		nocache_headers();
		if ( $sw ) {
			header( 'Content-Type: application/javascript; charset=utf-8' );
			header( 'Service-Worker-Allowed: /' );
			$ver = PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/sw.js' );
			$cfg = array(
				'v'       => $ver,
				'offline' => add_query_arg( 'pm_offline', $ver, home_url( '/' ) ),
				'assets'  => wp_parse_url( PM_URI . '/assets/', PHP_URL_PATH ),
				'click'   => esc_url_raw( rest_url( 'pivomart/v1/push/click/' ) ),
				'icon'    => pm_pwa_icon( 192 ),
			);
			echo 'self.PMSW=' . wp_json_encode( $cfg, JSON_UNESCAPED_SLASHES ) . ";\n"; // phpcs:ignore WordPress.Security.EscapeOutput
			readfile( PM_DIR . '/assets/sw.js' ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			exit;
		}
		if ( $man ) {
			header( 'Content-Type: application/manifest+json; charset=utf-8' );
			$name  = (string) Settings::get( 'push.name', '' ) ?: wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
			$icons = array();
			foreach ( array( 192, 512 ) as $s ) {
				$u = pm_pwa_icon( $s );
				if ( $u ) {
					$icons[] = array( 'src' => $u, 'sizes' => $s . 'x' . $s, 'type' => 'image/png', 'purpose' => 'any' );
				}
			}
			echo wp_json_encode( // phpcs:ignore WordPress.Security.EscapeOutput
				array(
					'name'             => $name,
					'short_name'       => (string) Settings::get( 'push.short_name', '' ) ?: mb_substr( $name, 0, 12 ),
					'start_url'        => add_query_arg( 'utm_source', 'pwa', home_url( '/' ) ),
					'scope'            => '/',
					'display'          => 'standalone',
					'background_color' => (string) Settings::get( 'tokens.surface', '#ffffff' ),
					'theme_color'      => (string) Settings::get( 'tokens.primary', '#df352e' ),
					'lang'             => 'tr',
					'icons'            => $icons,
				),
				JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
			);
			exit;
		}
		header( 'Content-Type: text/html; charset=utf-8' );
		$site = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
		$name = esc_html( $site );
		$col  = esc_attr( (string) Settings::get( 'tokens.primary', '#df352e' ) );
		echo '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . esc_html( pm_txt( 'pwa_off_title', array( 'site' => $site ) ) ) . '</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,sans-serif;color:#242424;background:#f5f6f8;padding:24px;box-sizing:border-box;text-align:center}main{max-width:360px}h1{font-size:22px;margin:0 0 8px}p{margin:0 0 20px;color:#6b6f76}button{font:inherit;font-weight:600;color:#fff;background:' . $col . ';border:0;border-radius:10px;padding:12px 22px;cursor:pointer}</style></head><body><main><h1>' . esc_html( pm_txt( 'pwa_off_h' ) ) . '</h1><p>' . esc_html( pm_txt( 'pwa_off_text', array( 'site' => $site ) ) ) . '</p><button onclick="location.reload()">' . esc_html( pm_txt( 'pwa_off_btn' ) ) . '</button></main></body></html>'; // phpcs:ignore WordPress.Security.EscapeOutput
		exit;
	},
	0
);

add_action(
	'wp_head',
	static function () {
		if ( ! pm_pwa_on() && ! pm_push_on() ) {
			return;
		}
		echo '<link rel="manifest" href="' . esc_url( home_url( '/manifest.webmanifest' ) ) . '">' . "\n";
		echo '<meta name="theme-color" content="' . esc_attr( (string) Settings::get( 'tokens.primary', '#df352e' ) ) . '">' . "\n";
		echo '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default">' . "\n";
		$icon = pm_pwa_icon( 180 );
		if ( $icon ) {
			echo '<link rel="apple-touch-icon" href="' . esc_url( $icon ) . '">' . "\n";
		}
	},
	3
);

// İstemci ayarı: kayıt + izin kutusu (bileşen: components/push).
add_filter(
	'pm_js_config',
	static function ( array $c ) {
		if ( ! pm_is_secure() || ( ! pm_pwa_on() && ! pm_push_on() ) ) {
			return $c;
		}
		$c['push'] = array(
			'sw'     => home_url( '/pm-sw.js' ),
			'on'     => pm_push_on(),
			'key'    => pm_push_on() ? pm_push_vapid()['public'] : '',
			'rest'   => esc_url_raw( rest_url( 'pivomart/v1/push/' ) ),
			'title'  => (string) Settings::get( 'push.title' ),
			'text'   => (string) Settings::get( 'push.text' ),
			'yes'    => (string) Settings::get( 'push.yes' ),
			'no'     => (string) Settings::get( 'push.no' ),
			'delay'  => max( 0, (int) Settings::get( 'push.delay', 20 ) ),
			'views'  => max( 1, (int) Settings::get( 'push.views', 2 ) ),
			'snooze' => max( 1, (int) Settings::get( 'push.snooze', 30 ) ),
			'ios'    => (bool) Settings::get( 'push.ios_hint', true ),
		);
		return $c;
	}
);
add_filter(
	'pm_request_components',
	static function ( array $ids ) {
		if ( pm_is_secure() && ( pm_pwa_on() || pm_push_on() ) ) {
			$ids[] = 'push';
		}
		return $ids;
	}
);

/* ───────────── REST: abone ol / ayrıl / tıklama ───────────── */

add_action(
	'rest_api_init',
	static function () {
		$open = '__return_true'; // Misafir; korumalar işlevlerde (aynı kaynak, hız sınırı, uç nokta beyaz listesi).
		register_rest_route( 'pivomart/v1', '/push/subscribe', array( 'methods' => 'POST', 'permission_callback' => $open, 'callback' => 'pm_push_rest_subscribe' ) );
		register_rest_route( 'pivomart/v1', '/push/unsubscribe', array( 'methods' => 'POST', 'permission_callback' => $open, 'callback' => 'pm_push_rest_unsubscribe' ) );
		register_rest_route( 'pivomart/v1', '/push/click/(?P<id>\d+)', array( 'methods' => 'POST', 'permission_callback' => $open, 'callback' => 'pm_push_rest_click' ) );
	}
);

function pm_push_rest_subscribe( WP_REST_Request $r ) {
	if ( ! pm_push_on() || ! pm_same_origin() ) {
		return new WP_Error( 'pm_push', 'Geçersiz istek.', array( 'status' => 403 ) );
	}
	$ip  = substr( preg_replace( '/[^0-9a-f:.]/i', '', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) ), 0, 45 ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$key = 'pm_ps_' . md5( $ip );
	$n   = (int) get_transient( $key );
	if ( $n >= 20 ) {
		return new WP_Error( 'pm_rate', 'Çok fazla deneme.', array( 'status' => 429 ) );
	}
	$ep   = (string) $r->get_param( 'endpoint' );
	$keys = (array) $r->get_param( 'keys' );
	$p256 = preg_replace( '/[^A-Za-z0-9_-]/', '', (string) ( $keys['p256dh'] ?? '' ) );
	$auth = preg_replace( '/[^A-Za-z0-9_-]/', '', (string) ( $keys['auth'] ?? '' ) );
	if ( strlen( $ep ) > 1000 || ! WebPush::allowed_endpoint( $ep ) || 65 !== strlen( WebPush::b64d( $p256 ) ) || 16 !== strlen( WebPush::b64d( $auth ) ) ) {
		return new WP_Error( 'pm_push', 'Geçersiz abonelik.', array( 'status' => 400 ) );
	}
	global $wpdb;
	$st  = $wpdb->prefix . 'pm_push_subs';
	$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, session_id FROM {$st} WHERE ep_hash = %s", sha1( $ep ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	// Alışveriş oturumu bağı (eklenti Canlı Alışveriş): null = bilgi yok (eski bağ kalır), '' = onay yok/geri alındı (bağ kopar),
	// 64 hex = ziyaretçinin onaylı oturumu. Abone her ziyarette yeniden kaydolur (izin verilmişse) → bağ ve son ziyaret tazelenir.
	$link = apply_filters( 'pm_push_session', null );
	$sess = $row ? (string) $row->session_id : '';
	if ( is_string( $link ) ) {
		$sess = preg_match( '/^[a-f0-9]{64}$/', $link ) ? $link : '';
	}
	$data = array(
		'endpoint'   => $ep,
		'ep_hash'    => sha1( $ep ),
		'p256dh'     => $p256,
		'auth'       => $auth,
		'device'     => 'mobile' === $r->get_param( 'device' ) ? 'mobile' : 'desktop',
		'last_seen'  => time(),
		'session_id' => $sess,
	);
	if ( $row ) {
		$wpdb->update( $st, $data, array( 'id' => (int) $row->id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return rest_ensure_response( array( 'ok' => true ) );
	}
	// Hız sınırı yalnız YENİ abonelikte (mevcut abonenin her sayfadaki tazelemesi sayılmaz).
	set_transient( $key, $n + 1, HOUR_IN_SECONDS );
	$data['created'] = time();
	$wpdb->insert( $st, $data ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return rest_ensure_response( array( 'ok' => true ) );
}

function pm_push_rest_unsubscribe( WP_REST_Request $r ) {
	if ( ! pm_same_origin() ) {
		return new WP_Error( 'pm_push', 'Geçersiz istek.', array( 'status' => 403 ) );
	}
	global $wpdb;
	$wpdb->delete( $wpdb->prefix . 'pm_push_subs', array( 'ep_hash' => sha1( (string) $r->get_param( 'endpoint' ) ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return rest_ensure_response( array( 'ok' => true ) );
}

// Servis çalışanı aynı kökenden çağırır; yalnız sayaç artar.
function pm_push_rest_click( WP_REST_Request $r ) {
	if ( ! pm_same_origin() ) {
		return new WP_Error( 'pm_push', 'Geçersiz istek.', array( 'status' => 403 ) );
	}
	if ( ! pm_count_once( 'push' . (int) $r['id'], DAY_IN_SECONDS ) ) {
		return rest_ensure_response( array( 'ok' => true ) );
	}
	global $wpdb;
	$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}pm_push_msgs SET clicks = clicks + 1 WHERE id = %d", (int) $r['id'] ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return rest_ensure_response( array( 'ok' => true ) );
}

/* ───────────── Gönderim (arka planda, gruplar halinde) ───────────── */

/** Abone kimlik listesi: tamsayı, tekil, en çok 5000. */
function pm_push_ids( $raw ): array {
	$raw = is_string( $raw ) ? explode( ',', $raw ) : (array) $raw;
	$ids = array_values( array_unique( array_filter( array_map( 'intval', $raw ), static fn( $i ) => $i > 0 ) ) );
	return array_slice( $ids, 0, 5000 );
}

/**
 * Bildirimi kuyruğa alır; send_at geldiğinde gönderim başlar. targets (abone kimlikleri) verilirse YALNIZ onlara gider
 * (audience 'list'); source = manual | panel | cart (sepet hatırlatma) — geçmişte ayrım için.
 */
function pm_push_create( array $m ): int {
	global $wpdb;
	$url = esc_url_raw( (string) ( $m['url'] ?? '' ), array( 'http', 'https' ) );
	$img = esc_url_raw( (string) ( $m['image'] ?? '' ), array( 'http', 'https' ) );
	$at  = max( time(), (int) ( $m['send_at'] ?? 0 ) );
	$ids = pm_push_ids( $m['targets'] ?? array() );
	if ( isset( $m['targets'] ) && ! $ids ) {
		return 0; // Hedef listesi verildi ama boş: herkese GİTMESİN.
	}
	$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prefix . 'pm_push_msgs',
		array(
			'title'    => mb_substr( sanitize_text_field( (string) $m['title'] ), 0, 120 ),
			'body'     => mb_substr( sanitize_text_field( (string) ( $m['body'] ?? '' ) ), 0, 255 ),
			'url'      => $url ?: home_url( '/' ),
			'image'    => $img,
			'audience' => $ids ? 'list' : ( in_array( $m['audience'] ?? '', array( 'mobile', 'desktop' ), true ) ? $m['audience'] : 'all' ),
			'targets'  => $ids ? implode( ',', $ids ) : null,
			'source'   => substr( sanitize_key( (string) ( $m['source'] ?? 'manual' ) ), 0, 20 ) ?: 'manual',
			'send_at'  => $at,
			'status'   => 'scheduled',
			'created'  => time(),
		)
	);
	$id = (int) $wpdb->insert_id;
	wp_schedule_single_event( $at, 'pm_push_send', array( $id ) );
	if ( $at <= time() + 5 ) {
		spawn_cron();
	}
	return $id;
}

add_action( 'pm_push_send', 'pm_push_send_batch' );

function pm_push_send_batch( int $id ): void {
	global $wpdb;
	$mt  = $wpdb->prefix . 'pm_push_msgs';
	$st  = $wpdb->prefix . 'pm_push_subs';
	$msg = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$mt} WHERE id = %d", $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	if ( ! $msg || in_array( $msg->status, array( 'done', 'cancelled' ), true ) || (int) $msg->send_at > time() + 5 ) {
		return;
	}
	if ( 'list' === $msg->audience ) {
		$ids = pm_push_ids( (string) $msg->targets );
		$aud = $ids ? ' AND id IN (' . implode( ',', $ids ) . ')' : ' AND 1 = 0';
	} else {
		$aud = 'all' === $msg->audience ? '' : $wpdb->prepare( ' AND device = %s', $msg->audience );
	}
	$subs = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$st} WHERE id > %d{$aud} ORDER BY id LIMIT %d", (int) $msg->cursor_id, PM_PUSH_BATCH ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	if ( ! $subs ) {
		$wpdb->update( $mt, array( 'status' => 'done' ), array( 'id' => $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return;
	}
	$wpdb->update( $mt, array( 'status' => 'sending' ), array( 'id' => $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$vapid   = pm_push_vapid();
	$payload = wp_json_encode(
		array(
			'id'    => (int) $msg->id,
			'title' => $msg->title,
			'body'  => $msg->body,
			'url'   => $msg->url,
			'image' => $msg->image,
			'icon'  => pm_pwa_icon( 192 ),
		),
		JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
	);
	$reqs = array();
	foreach ( $subs as $s ) {
		if ( ! WebPush::allowed_endpoint( $s->endpoint ) ) {
			continue;
		}
		$q                 = WebPush::request( array( 'endpoint' => $s->endpoint, 'p256dh' => $s->p256dh, 'auth' => $s->auth ), (string) $payload, $vapid );
		$reqs[ (int) $s->id ] = array( 'url' => $q['url'], 'headers' => $q['headers'], 'data' => $q['body'], 'type' => 'POST' );
	}
	$ok   = 0;
	$fail = 0;
	$gone = array();
	if ( $reqs ) {
		$res = \WpOrg\Requests\Requests::request_multiple( $reqs, array( 'timeout' => 15, 'connect_timeout' => 8 ) );
		foreach ( $res as $sid => $r ) {
			$code = $r instanceof \WpOrg\Requests\Response ? (int) $r->status_code : 0;
			if ( $code >= 200 && $code < 300 ) {
				++$ok;
			} else {
				++$fail;
				if ( in_array( $code, array( 404, 410 ), true ) ) {
					$gone[] = (int) $sid; // Abonelik sona ermiş (izin kaldırıldı / tarayıcı silindi).
				}
			}
		}
	}
	if ( $gone ) {
		$wpdb->query( "DELETE FROM {$st} WHERE id IN (" . implode( ',', array_map( 'intval', $gone ) ) . ')' ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	}
	$last = (int) end( $subs )->id;
	$wpdb->query( $wpdb->prepare( "UPDATE {$mt} SET cursor_id = %d, sent = sent + %d, failed = failed + %d WHERE id = %d", $last, $ok, $fail, $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	if ( count( $subs ) < PM_PUSH_BATCH ) {
		$wpdb->update( $mt, array( 'status' => 'done' ), array( 'id' => $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return;
	}
	wp_schedule_single_event( time(), 'pm_push_send', array( $id ) ); // Sonraki grup.
	spawn_cron();
}

/* ───────────── Yönetim: Pivomart → Bildirim gönder ───────────── */

add_action(
	'admin_menu',
	static function () {
		add_submenu_page( 'pivomart', 'Bildirim gönder', 'Bildirim gönder', 'manage_woocommerce', 'pm-push', 'pm_push_admin_page' );
	},
	21
);

function pm_push_admin_page(): void {
	if ( ! current_user_can( 'manage_woocommerce' ) ) {
		return;
	}
	global $wpdb;
	$counts = $wpdb->get_results( "SELECT device, COUNT(*) n FROM {$wpdb->prefix}pm_push_subs GROUP BY device", OBJECT_K ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$mob    = (int) ( $counts['mobile']->n ?? 0 );
	$desk   = (int) ( $counts['desktop']->n ?? 0 );
	$msgs   = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}pm_push_msgs ORDER BY id DESC LIMIT 50" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$camps  = function_exists( 'pm_active_campaigns' ) ? pm_active_campaigns() : array();
	$msg    = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$state  = array( 'scheduled' => 'Zamanlandı', 'sending' => 'Gönderiliyor', 'done' => 'Gönderildi', 'cancelled' => 'İptal' );
	$aud    = array( 'all' => 'Herkes', 'mobile' => 'Mobil', 'desktop' => 'Masaüstü', 'list' => 'Seçili aboneler' );
	?>
	<div class="wrap">
		<h1>Bildirim gönder</h1>
		<?php if ( 'sent' === $msg ) : ?><div class="notice notice-success is-dismissible"><p>Bildirim kuyruğa alındı. Gönderim arka planda yapılır; sayılar birkaç dakika içinde güncellenir.</p></div><?php endif; ?>
		<?php if ( 'err' === $msg ) : ?><div class="notice notice-error is-dismissible"><p>Başlık zorunlu.</p></div><?php endif; ?>
		<?php if ( ! pm_push_on() ) : ?>
			<div class="notice notice-warning"><p>Bildirim izni şu an sorulmuyor. Açmak için: <a href="<?php echo esc_url( admin_url( 'admin.php?page=pivomart&tab=push' ) ); ?>">Pivomart → Bildirimler ve uygulama</a>. Site https olmalı.</p></div>
		<?php endif; ?>
		<p style="font-size:15px"><b><?php echo esc_html( number_format_i18n( $mob + $desk ) ); ?></b> abone · mobil <?php echo esc_html( number_format_i18n( $mob ) ); ?> · masaüstü <?php echo esc_html( number_format_i18n( $desk ) ); ?></p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="max-width:640px;background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:16px 20px">
			<input type="hidden" name="action" value="pm_push_new">
			<?php wp_nonce_field( 'pm_push_new' ); ?>
			<h2 style="margin-top:0">Yeni bildirim</h2>
			<?php if ( $camps ) : ?>
				<p><label>Kampanyadan doldur<br><select name="campaign" id="pm-push-camp"><option value="">— Seçin —</option>
				<?php foreach ( $camps as $c ) : ?>
					<option value="<?php echo (int) $c['id']; ?>" data-title="<?php echo esc_attr( $c['title'] ); ?>" data-body="<?php echo esc_attr( wp_strip_all_tags( (string) get_the_excerpt( $c['id'] ) ) ); ?>" data-url="<?php echo esc_url( get_permalink( $c['id'] ) ); ?>" data-image="<?php echo esc_url( (string) get_the_post_thumbnail_url( $c['id'], 'large' ) ); ?>"><?php echo esc_html( $c['title'] ); ?></option>
				<?php endforeach; ?>
				</select></label></p>
			<?php endif; ?>
			<p><label>Başlık (en çok 60 karakter önerilir)<br><input type="text" name="title" id="pm-push-title" class="large-text" maxlength="120" required></label></p>
			<p><label>Metin<br><textarea name="body" id="pm-push-body" class="large-text" rows="2" maxlength="255"></textarea></label></p>
			<p><label>Bağlantı (tıklanınca açılacak sayfa)<br><input type="url" name="url" id="pm-push-url" class="large-text" placeholder="<?php echo esc_attr( home_url( '/kampanyalar/' ) ); ?>"></label></p>
			<p><label>Görsel adresi (isteğe bağlı; Android/Windows'ta büyük görsel)<br><input type="url" name="image" id="pm-push-image" class="large-text"></label></p>
			<p><label>Kime<br><select name="audience"><option value="all">Herkes</option><option value="mobile">Yalnız mobil</option><option value="desktop">Yalnız masaüstü</option></select></label>
			&nbsp; <label>Ne zaman (boş = hemen)<br><input type="datetime-local" name="send_at"></label></p>
			<p><button class="button button-primary">Gönder</button></p>
		</form>
		<script>
		(function(){var s=document.getElementById('pm-push-camp');if(!s)return;s.addEventListener('change',function(){var o=s.options[s.selectedIndex];['title','body','url','image'].forEach(function(k){if(o.value)document.getElementById('pm-push-'+k).value=o.getAttribute('data-'+k)||'';});});})();
		</script>
		<h2>Geçmiş</h2>
		<table class="widefat striped">
			<thead><tr><th>Başlık</th><th>Kime</th><th>Zaman</th><th>Durum</th><th>Gönderilen</th><th>Ulaşamayan</th><th>Tıklanan</th></tr></thead>
			<tbody>
			<?php if ( ! $msgs ) : ?><tr><td colspan="7">Henüz bildirim gönderilmedi.</td></tr><?php endif; ?>
			<?php foreach ( $msgs as $m ) : ?>
				<tr>
					<td><b><?php echo esc_html( $m->title ); ?></b><br><span style="color:#646970"><?php echo esc_html( $m->body ); ?></span></td>
					<td><?php echo esc_html( $aud[ $m->audience ] ?? $m->audience ); ?></td>
					<td><?php echo esc_html( wp_date( 'd.m.Y H:i', (int) $m->send_at ) ); ?></td>
					<td><?php echo esc_html( $state[ $m->status ] ?? $m->status ); ?></td>
					<td><?php echo esc_html( number_format_i18n( (int) $m->sent ) ); ?></td>
					<td><?php echo esc_html( number_format_i18n( (int) $m->failed ) ); ?></td>
					<td><?php echo esc_html( number_format_i18n( (int) $m->clicks ) ); ?><?php echo $m->sent ? ' <span style="color:#646970">(%' . esc_html( number_format_i18n( 100 * $m->clicks / $m->sent, 1 ) ) . ')</span>' : ''; ?></td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<p class="description">Gönderim WordPress zamanlayıcısıyla yapılır. Çok abone olduğunda sunucuda gerçek cron tanımlıysa daha düzenli çalışır.</p>
	</div>
	<?php
}

add_action(
	'admin_post_pm_push_new',
	static function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_push_new' );
		$title = sanitize_text_field( wp_unslash( $_POST['title'] ?? '' ) );
		if ( '' === $title ) {
			wp_safe_redirect( admin_url( 'admin.php?page=pm-push&pm_msg=err' ) );
			exit;
		}
		$at = sanitize_text_field( wp_unslash( $_POST['send_at'] ?? '' ) );
		$ts = 0;
		if ( '' !== $at ) {
			$d  = date_create_immutable( $at, wp_timezone() );
			$ts = $d ? $d->getTimestamp() : 0;
		}
		pm_push_create(
			array(
				'title'    => $title,
				'body'     => sanitize_text_field( wp_unslash( $_POST['body'] ?? '' ) ),
				'url'      => esc_url_raw( wp_unslash( $_POST['url'] ?? '' ), array( 'http', 'https' ) ),
				'image'    => esc_url_raw( wp_unslash( $_POST['image'] ?? '' ), array( 'http', 'https' ) ),
				'audience' => sanitize_key( wp_unslash( $_POST['audience'] ?? 'all' ) ),
				'send_at'  => $ts,
			)
		);
		wp_safe_redirect( admin_url( 'admin.php?page=pm-push&pm_msg=sent' ) );
		exit;
	}
);
