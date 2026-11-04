<?php
/**
 * Tarayıcı bildirimleri (Pivomart Web Push) — PivoXML panelinden yönetim (Site > Bildirimler, eklenti ≥0.72.0).
 *
 * Abonelikler ve gönderim TEMADADIR (pm_push_subs / pm_push_msgs, pm_push_create). Bu sınıf:
 *   - aboneyi Canlı Alışveriş oturumuyla birleştirip listeler (gezdiği ürünler, sepet, sipariş) — YALNIZ ziyaretçi alışveriş
 *     analizine de onay verdiyse; onaysız abone anonimdir (tema bağı `pm_push_session` filtresiyle kurar),
 *   - herkese / cihaza / seçili abonelere / bir gruba (segment) bildirim kuyruğa alır,
 *   - isteğe bağlı otomatik sepet hatırlatması gönderir (varsayılan KAPALI; oturum başına bir kez, abone başına günde en çok bir).
 *
 *   GET  /push               → durum + sayılar + ayarlar + son 50 bildirim
 *   GET  /push/subscribers   → ?segment=&device=&q=&min_total=&sort=&dir=&page=&per_page=
 *   POST /push/send          → { title, body, url, image, send_at, target: { type: all|mobile|desktop|ids|segment, ids?, filter? } }
 *   PUT  /push/settings      → { cart: { enabled, delay, min_total, title, body }, live_enabled? }
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class VST_Push {

	const OPTION   = 'vst_push_settings';
	const REMINDED = 'vst_push_reminded';
	const HOOK     = 'vst_push_cart';
	const SEGMENTS = array( 'all', 'linked', 'anon', 'browsing', 'cart', 'abandoned', 'ordered', 'recent' );
	/** Sepeti bu süredir hareketsiz = "sepette bıraktı" (Canlı Alışveriş ekranıyla aynı eşik). */
	const ABANDON_AFTER = 1800;

	public static function hooks() {
		add_action( 'rest_api_init', array( self::class, 'routes' ) );
		add_filter(
			'cron_schedules',
			static function ( $s ) {
				$s['vst_fifteen_minutes'] = array( 'interval' => 900, 'display' => 'Velocity 15 dakika' );
				return $s;
			}
		);
		add_action( 'init', array( self::class, 'schedule' ) );
		add_action( self::HOOK, array( self::class, 'cart_reminders' ) );
	}

	public static function permission() {
		return current_user_can( 'manage_options' );
	}

	public static function routes() {
		$p = array( self::class, 'permission' );
		register_rest_route( VST_REST_NS, '/push', array( 'methods' => 'GET', 'callback' => array( self::class, 'overview' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/push/subscribers', array( 'methods' => 'GET', 'callback' => array( self::class, 'subscribers' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/push/send', array( 'methods' => 'POST', 'callback' => array( self::class, 'send' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/push/settings', array( 'methods' => 'PUT', 'callback' => array( self::class, 'save_settings' ), 'permission_callback' => $p ) );
	}

	/* ───────────── Ayarlar ───────────── */

	public static function defaults() {
		return array(
			'cart' => array(
				'enabled'   => false,
				'delay'     => 60,
				'min_total' => 0,
				'title'     => 'Sepetinizde ürün bekliyor',
				'body'      => '{urun} sepetinizde. Kaldığınız yerden devam edebilirsiniz.',
			),
		);
	}

	public static function settings() {
		$d = self::defaults();
		$s = get_option( self::OPTION, array() );
		$c = is_array( $s['cart'] ?? null ) ? $s['cart'] : array();
		return array(
			'cart' => array(
				'enabled'   => ! empty( $c['enabled'] ),
				'delay'     => max( 15, min( 1440, (int) ( $c['delay'] ?? $d['cart']['delay'] ) ) ),
				'min_total' => max( 0, (float) ( $c['min_total'] ?? 0 ) ),
				'title'     => self::text( $c['title'] ?? '', 120 ) ?: $d['cart']['title'],
				'body'      => self::text( $c['body'] ?? '', 255 ) ?: $d['cart']['body'],
			),
		);
	}

	private static function text( $v, $len ) {
		return is_scalar( $v ) ? mb_substr( sanitize_text_field( (string) $v ), 0, $len ) : '';
	}

	/* ───────────── Yetenekler ───────────── */

	/** Tema Web Push'u kurulu mu (tablolar + gönderim). */
	private static function theme_push() {
		return function_exists( 'pm_push_create' ) && function_exists( 'pm_push_on' );
	}

	/** Tema hedefli gönderimi destekliyor mu (Pivomart ≥0.2.37: targets + session_id). Yoksa listeye gönderim HERKESE giderdi. */
	private static function targets_ok() {
		return function_exists( 'pm_push_ids' ) && (int) get_option( 'pm_db_version' ) >= 5;
	}

	/** Canlı Alışveriş tabloları hazır ve takip açık mı. */
	private static function live() {
		$module  = class_exists( 'VST_Modules' ) && VST_Modules::on( 'live_shopping' );
		$tables  = class_exists( 'VST_Live_Shopping_Store' ) && '' !== (string) get_option( 'vst_live_schema', '' );
		$s       = class_exists( 'VST_Live_Shopping' ) ? VST_Live_Shopping::settings() : array( 'enabled' => false, 'consent_required' => true, 'retention_days' => 7 );
		return array(
			'module'           => $module,
			'tables'           => $tables,
			'enabled'          => $module && ! empty( $s['enabled'] ),
			'consent_required' => ! empty( $s['consent_required'] ),
			'retention_days'   => (int) $s['retention_days'],
		);
	}

	private static function tables() {
		global $wpdb;
		return array(
			'subs'     => $wpdb->prefix . 'pm_push_subs',
			'msgs'     => $wpdb->prefix . 'pm_push_msgs',
			'sessions' => $wpdb->prefix . 'vst_live_sessions',
			'events'   => $wpdb->prefix . 'vst_live_events',
		);
	}

	/* ───────────── Sorgu ───────────── */

	/** Süzgeç → [FROM+JOIN, WHERE] (sessions birleşimi yalnız tablolar varsa). */
	private static function query_parts( array $f, $joined ) {
		global $wpdb;
		$t     = self::tables();
		$now   = time();
		$from  = "{$t['subs']} p" . ( $joined ? " LEFT JOIN {$t['sessions']} s ON s.id = p.session_id AND p.session_id <> ''" : '' );
		$where = array( '1=1' );
		$seg   = in_array( $f['segment'] ?? 'all', self::SEGMENTS, true ) ? $f['segment'] : 'all';
		if ( ! $joined && ! in_array( $seg, array( 'all', 'anon', 'recent' ), true ) ) {
			$where[] = '1=0'; // davranış verisi yok
		} elseif ( $joined ) {
			switch ( $seg ) {
				case 'linked':
					$where[] = 's.id IS NOT NULL';
					break;
				case 'anon':
					$where[] = 's.id IS NULL';
					break;
				case 'browsing':
					$where[] = 's.id IS NOT NULL AND s.cart_count = 0 AND s.order_id = 0';
					break;
				case 'cart':
					$where[] = 's.cart_count > 0 AND s.order_id = 0';
					break;
				case 'abandoned':
					$where[] = $wpdb->prepare( 's.cart_count > 0 AND s.order_id = 0 AND s.last_seen <= %d', $now - self::ABANDON_AFTER );
					break;
				case 'ordered':
					$where[] = 's.order_id > 0';
					break;
			}
		}
		// p.last_seen yalnız tema ≥0.2.37 tablosunda (pm_db_version 5) var.
		$seen = self::targets_ok() ? ( $joined ? 'GREATEST(p.last_seen, p.created, COALESCE(s.last_seen, 0))' : 'GREATEST(p.last_seen, p.created)' ) : 'p.created';
		if ( 'recent' === $seg ) {
			$where[] = $wpdb->prepare( "{$seen} >= %d", $now - DAY_IN_SECONDS );
		}
		if ( in_array( $f['device'] ?? '', array( 'mobile', 'desktop' ), true ) ) {
			$where[] = $wpdb->prepare( 'p.device = %s', $f['device'] );
		}
		$min = (float) ( $f['min_total'] ?? 0 );
		if ( $joined && $min > 0 ) {
			$where[] = $wpdb->prepare( 's.cart_total >= %f AND s.order_id = 0', $min );
		}
		$q = self::text( $f['q'] ?? '', 100 );
		if ( $joined && '' !== $q ) {
			$like    = '%' . $wpdb->esc_like( $q ) . '%';
			$slug    = '%' . $wpdb->esc_like( sanitize_title( $q ) ) . '%';
			$where[] = $wpdb->prepare(
				"(s.cart_json LIKE %s OR s.page_title LIKE %s OR EXISTS (SELECT 1 FROM {$t['events']} e WHERE e.session_id = s.id AND e.type = 'page' AND e.message LIKE %s))",
				$like,
				$like,
				$slug
			);
		}
		return array( $from, implode( ' AND ', $where ), $seen );
	}

	private static function filter_from( $src ) {
		return array(
			'segment'   => is_string( $src['segment'] ?? null ) ? $src['segment'] : 'all',
			'device'    => is_string( $src['device'] ?? null ) ? $src['device'] : '',
			'q'         => is_scalar( $src['q'] ?? null ) ? (string) $src['q'] : '',
			'min_total' => is_numeric( $src['min_total'] ?? null ) ? (float) $src['min_total'] : 0,
		);
	}

	/* ───────────── Uçlar ───────────── */

	public static function overview() {
		global $wpdb;
		$t    = self::tables();
		$live = self::live();
		$out  = array(
			'available' => self::theme_push(),
			'targets'   => self::targets_ok(),
			'enabled'   => self::theme_push() && pm_push_on(),
			'live'      => $live,
			'settings'  => self::settings(),
			'counts'    => null,
			'messages'  => array(),
		);
		if ( ! self::theme_push() || (int) get_option( 'pm_db_version' ) < 1 ) {
			return self::no_store( $out );
		}
		$joined = $live['tables'] && self::targets_ok();
		$now    = time();
		if ( $joined ) {
			$c = $wpdb->get_row( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare(
					"SELECT COUNT(*) total, COALESCE(SUM(p.device = 'mobile'), 0) mobile, COALESCE(SUM(p.device = 'desktop'), 0) desktop,
					COALESCE(SUM(s.id IS NOT NULL), 0) linked, COALESCE(SUM(s.cart_count > 0 AND s.order_id = 0), 0) cart,
					COALESCE(SUM(s.cart_count > 0 AND s.order_id = 0 AND s.last_seen <= %d), 0) abandoned, COALESCE(SUM(s.order_id > 0), 0) ordered
					FROM {$t['subs']} p LEFT JOIN {$t['sessions']} s ON s.id = p.session_id AND p.session_id <> ''", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
					$now - self::ABANDON_AFTER
				),
				ARRAY_A
			);
		} else {
			$c = $wpdb->get_row( "SELECT COUNT(*) total, COALESCE(SUM(device = 'mobile'), 0) mobile, COALESCE(SUM(device = 'desktop'), 0) desktop FROM {$t['subs']}", ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		}
		$out['counts'] = $c ? array_map( 'intval', $c ) : null;
		$cols          = self::targets_ok() ? 'id, title, body, url, image, audience, targets, source, send_at, status, sent, failed, clicks, created' : 'id, title, body, url, image, audience, send_at, status, sent, failed, clicks, created';
		$rows          = $wpdb->get_results( "SELECT {$cols} FROM {$t['msgs']} ORDER BY id DESC LIMIT 50", ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		foreach ( (array) $rows as $m ) {
			$out['messages'][] = array(
				'id'       => (int) $m['id'],
				'title'    => (string) $m['title'],
				'body'     => (string) $m['body'],
				'url'      => (string) $m['url'],
				'image'    => (string) $m['image'],
				'audience' => (string) $m['audience'],
				'targets'  => isset( $m['targets'] ) && '' !== (string) $m['targets'] ? count( explode( ',', (string) $m['targets'] ) ) : null,
				'source'   => (string) ( $m['source'] ?? 'manual' ),
				'send_at'  => (int) $m['send_at'],
				'status'   => (string) $m['status'],
				'sent'     => (int) $m['sent'],
				'failed'   => (int) $m['failed'],
				'clicks'   => (int) $m['clicks'],
			);
		}
		return self::no_store( $out );
	}

	public static function subscribers( WP_REST_Request $r ) {
		global $wpdb;
		if ( ! self::theme_push() ) {
			return new WP_Error( 'vst_push_theme', 'Bu sitede Pivomart bildirimleri yok.', array( 'status' => 409 ) );
		}
		$t      = self::tables();
		$joined = self::live()['tables'] && self::targets_ok();
		list( $from, $where, $seen ) = self::query_parts( self::filter_from( $r->get_params() ), $joined );
		$per  = max( 10, min( 100, (int) ( $r->get_param( 'per_page' ) ?: 25 ) ) );
		$page = max( 1, (int) ( $r->get_param( 'page' ) ?: 1 ) );
		$sort = (string) $r->get_param( 'sort' );
		$dir  = 'asc' === $r->get_param( 'dir' ) ? 'ASC' : 'DESC';
		$by   = array(
			'last_seen'  => $seen,
			'created'    => 'p.created',
			'cart_total' => $joined ? 'COALESCE(s.cart_total, 0)' : 'p.created',
			'device'     => 'p.device',
		);
		$order = ( $by[ $sort ] ?? $seen ) . " {$dir}, p.id DESC";
		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$from} WHERE {$where}" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$cols  = $joined
			? "p.id, p.device, p.created, {$seen} seen, s.id sid, s.user_id, s.page_title, s.cart_json, s.cart_count, s.cart_total, s.currency, s.order_id, s.last_seen s_seen"
			: "p.id, p.device, p.created, {$seen} seen";
		$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT {$cols} FROM {$from} WHERE {$where} ORDER BY {$order} LIMIT %d OFFSET %d", $per, ( $page - 1 ) * $per ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$views = $joined ? self::viewed( array_filter( array_column( (array) $rows, 'sid' ) ) ) : array();
		$now   = time();
		$out   = array();
		foreach ( (array) $rows as $row ) {
			$sid  = (string) ( $row['sid'] ?? '' );
			$cart = $sid ? json_decode( (string) $row['cart_json'], true ) : null;
			$who  = null;
			if ( $sid && (int) $row['user_id'] > 0 ) {
				$u   = get_userdata( (int) $row['user_id'] );
				$who = $u ? ( $u->display_name ?: $u->user_login ) : null;
			}
			$state = 'anon';
			if ( $sid ) {
				$state = (int) $row['order_id'] > 0 ? 'ordered' : ( (int) $row['cart_count'] > 0 ? ( (int) $row['s_seen'] <= $now - self::ABANDON_AFTER ? 'abandoned' : 'cart' ) : 'browsing' );
			}
			$items = array();
			foreach ( array_slice( (array) ( $cart['items'] ?? array() ), 0, 10 ) as $it ) {
				$items[] = array(
					'name'  => (string) ( $it['name'] ?? '' ),
					'qty'   => (float) ( $it['quantity'] ?? 0 ),
					'total' => (float) ( $it['total'] ?? 0 ),
					'url'   => (string) ( $it['url'] ?? '' ),
				);
			}
			$order = null;
			if ( $sid && (int) $row['order_id'] > 0 && function_exists( 'wc_get_order' ) ) {
				$o     = wc_get_order( (int) $row['order_id'] );
				$order = $o ? array( 'id' => $o->get_id(), 'number' => (string) $o->get_order_number(), 'status' => (string) $o->get_status() ) : array( 'id' => (int) $row['order_id'], 'number' => (string) $row['order_id'], 'status' => '' );
			}
			$out[] = array(
				'id'         => (int) $row['id'],
				'device'     => (string) $row['device'],
				'created'    => (int) $row['created'],
				'last_seen'  => (int) $row['seen'],
				'linked'     => '' !== $sid,
				'state'      => $state,
				'customer'   => $who,
				'page'       => $sid ? (string) $row['page_title'] : '',
				'cart'       => $sid ? array( 'count' => (float) $row['cart_count'], 'total' => (float) $row['cart_total'], 'currency' => (string) $row['currency'], 'items' => $items ) : null,
				'order'      => $order,
				'viewed'     => $views[ $sid ] ?? array(),
			);
		}
		return self::no_store( array( 'rows' => $out, 'total' => $total, 'page' => $page, 'per_page' => $per ) );
	}

	/** Oturum başına son gezilen ÜRÜN sayfaları (en çok 8, yeniden eskiye, tekil). */
	private static function viewed( array $sids ) {
		global $wpdb;
		if ( ! $sids ) {
			return array();
		}
		$t     = self::tables();
		$in    = implode( ',', array_fill( 0, count( $sids ), '%s' ) );
		$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT session_id, message FROM {$t['events']} WHERE type = 'page' AND session_id IN ({$in}) ORDER BY id DESC LIMIT 3000", ...array_values( $sids ) ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$cache = array();
		$out   = array();
		foreach ( (array) $rows as $e ) {
			$sid  = (string) $e['session_id'];
			$path = (string) $e['message'];
			if ( '' === $path || '/' !== $path[0] || count( $out[ $sid ] ?? array() ) >= 8 ) {
				continue;
			}
			if ( ! array_key_exists( $path, $cache ) ) {
				$pid            = url_to_postid( home_url( $path ) );
				$cache[ $path ] = $pid && 'product' === get_post_type( $pid ) ? array( 'id' => (int) $pid, 'title' => (string) get_the_title( $pid ), 'url' => (string) get_permalink( $pid ) ) : null;
			}
			$p = $cache[ $path ];
			if ( $p && ! in_array( $p['id'], array_column( $out[ $sid ] ?? array(), 'id' ), true ) ) {
				$out[ $sid ][] = $p;
			}
		}
		return $out;
	}

	public static function send( WP_REST_Request $r ) {
		if ( ! self::theme_push() ) {
			return new WP_Error( 'vst_push_theme', 'Bu sitede Pivomart bildirimleri yok.', array( 'status' => 409 ) );
		}
		$title = self::text( $r->get_param( 'title' ), 120 );
		if ( '' === $title ) {
			return new WP_Error( 'vst_push_title', 'Başlık zorunlu.', array( 'status' => 400 ) );
		}
		$target = (array) $r->get_param( 'target' );
		$type   = (string) ( $target['type'] ?? 'all' );
		$msg    = array(
			'title'   => $title,
			'body'    => self::text( $r->get_param( 'body' ), 255 ),
			'url'     => esc_url_raw( (string) $r->get_param( 'url' ), array( 'http', 'https' ) ),
			'image'   => esc_url_raw( (string) $r->get_param( 'image' ), array( 'http', 'https' ) ),
			'send_at' => max( 0, (int) $r->get_param( 'send_at' ) ),
			'source'  => 'panel',
		);
		$count = null;
		if ( in_array( $type, array( 'ids', 'segment' ), true ) ) {
			if ( ! self::targets_ok() ) {
				return new WP_Error( 'vst_push_targets', 'Seçili abonelere gönderim için Pivomart teması güncellenmeli (≥0.2.37).', array( 'status' => 409 ) );
			}
			if ( 'ids' === $type ) {
				$ids = pm_push_ids( (array) ( $target['ids'] ?? array() ) );
			} else {
				global $wpdb;
				$joined = self::live()['tables'];
				list( $from, $where )  = self::query_parts( self::filter_from( (array) ( $target['filter'] ?? array() ) ), $joined );
				$ids = array_map( 'intval', (array) $wpdb->get_col( "SELECT p.id FROM {$from} WHERE {$where} ORDER BY p.id LIMIT 5000" ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			}
			if ( ! $ids ) {
				return new WP_Error( 'vst_push_empty', 'Bu seçimde abone yok.', array( 'status' => 400 ) );
			}
			$msg['targets'] = $ids;
			$count          = count( $ids );
		} else {
			$msg['audience'] = in_array( $type, array( 'mobile', 'desktop' ), true ) ? $type : 'all';
		}
		$id = (int) pm_push_create( $msg );
		if ( ! $id ) {
			return new WP_Error( 'vst_push_fail', 'Bildirim kuyruğa alınamadı.', array( 'status' => 500 ) );
		}
		return rest_ensure_response( array( 'ok' => true, 'id' => $id, 'recipients' => $count ) );
	}

	public static function save_settings( WP_REST_Request $r ) {
		$cur  = self::settings();
		$cart = (array) $r->get_param( 'cart' );
		if ( $cart ) {
			$cur['cart'] = array_merge( $cur['cart'], array_intersect_key( $cart, $cur['cart'] ) );
		}
		update_option( self::OPTION, $cur, false );
		$live = $r->get_param( 'live_enabled' );
		if ( null !== $live && class_exists( 'VST_Modules' ) ) {
			// Canlı Alışveriş: modül + takip birlikte. Onay sorusu (consent_required) mevcut ayardan korunur (varsayılan AÇIK).
			if ( $live ) {
				VST_Modules::set( array( 'live_shopping' => true ) );
			}
			$s            = get_option( 'vst_live_settings', array() );
			$s            = is_array( $s ) ? $s : array();
			$s['enabled'] = (bool) $live;
			update_option( 'vst_live_settings', $s, false );
		}
		self::schedule();
		return rest_ensure_response( array( 'ok' => true, 'settings' => self::settings(), 'live' => self::live() ) );
	}

	/* ───────────── Otomatik sepet hatırlatma ───────────── */

	public static function schedule() {
		$on   = self::settings()['cart']['enabled'];
		$next = wp_next_scheduled( self::HOOK );
		if ( $on && ! $next ) {
			wp_schedule_event( time() + 300, 'vst_fifteen_minutes', self::HOOK );
		} elseif ( ! $on && $next ) {
			wp_clear_scheduled_hook( self::HOOK );
		}
	}

	/** Şablon doldur: {urun} (ilk ürün + "ve N ürün daha"), {adet}, {tutar}. */
	public static function fill( $tpl, array $cart, $total_text ) {
		$items = array_values( (array) ( $cart['items'] ?? array() ) );
		$first = (string) ( $items[0]['name'] ?? '' );
		$more  = count( $items ) - 1;
		$name  = $first ? ( $more > 0 ? sprintf( '%s ve %d ürün daha', $first, $more ) : $first ) : 'Seçtiğiniz ürünler';
		$qty   = 0;
		foreach ( $items as $it ) {
			$qty += (float) ( $it['quantity'] ?? 0 );
		}
		$out = strtr( (string) $tpl, array( '{urun}' => $name, '{adet}' => (string) (int) $qty, '{tutar}' => (string) $total_text ) );
		return trim( preg_replace( '/\s+/', ' ', $out ) );
	}

	public static function cart_reminders() {
		$cfg = self::settings()['cart'];
		if ( ! $cfg['enabled'] || ! self::theme_push() || ! self::targets_ok() || ! self::live()['tables'] || ! pm_push_on() ) {
			return;
		}
		global $wpdb;
		$t     = self::tables();
		$now   = time();
		$delay = $cfg['delay'] * MINUTE_IN_SECONDS;
		$rows  = $wpdb->get_results( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			$wpdb->prepare(
				"SELECT p.id pid, s.id sid, s.cart_json, s.cart_total, s.currency FROM {$t['subs']} p JOIN {$t['sessions']} s ON s.id = p.session_id
				WHERE p.session_id <> '' AND s.cart_count > 0 AND s.order_id = 0 AND s.last_seen <= %d AND s.last_seen >= %d AND s.cart_total >= %f
				ORDER BY s.last_seen ASC LIMIT 50", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$now - $delay,
				$now - $delay - 6 * HOUR_IN_SECONDS, // çok eski sepetlere geç hatırlatma gitmesin
				$cfg['min_total']
			),
			ARRAY_A
		);
		if ( ! $rows ) {
			return;
		}
		$done = get_option( self::REMINDED, array() );
		$done = is_array( $done ) ? array_filter( $done, static fn( $ts ) => (int) $ts > $now - 14 * DAY_IN_SECONDS ) : array();
		foreach ( $rows as $row ) {
			$sk = 's:' . $row['sid'];
			$pk = 'p:' . $row['pid'];
			// Oturum başına bir kez; aynı aboneye 24 saatte en çok bir hatırlatma.
			if ( isset( $done[ $sk ] ) || ( isset( $done[ $pk ] ) && (int) $done[ $pk ] > $now - DAY_IN_SECONDS ) ) {
				continue;
			}
			$cart  = json_decode( (string) $row['cart_json'], true ) ?: array();
			$total = function_exists( 'wc_price' ) ? html_entity_decode( wp_strip_all_tags( wc_price( (float) $row['cart_total'], array( 'currency' => (string) $row['currency'] ) ) ), ENT_QUOTES, 'UTF-8' ) : (string) $row['cart_total'];
			pm_push_create(
				array(
					'title'   => self::fill( $cfg['title'], $cart, $total ),
					'body'    => self::fill( $cfg['body'], $cart, $total ),
					'url'     => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/' ),
					'targets' => array( (int) $row['pid'] ),
					'source'  => 'cart',
				)
			);
			$done[ $sk ] = $now;
			$done[ $pk ] = $now;
		}
		update_option( self::REMINDED, array_slice( $done, -5000, null, true ), false );
	}

	private static function no_store( $data ) {
		$res = rest_ensure_response( $data );
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}
}
