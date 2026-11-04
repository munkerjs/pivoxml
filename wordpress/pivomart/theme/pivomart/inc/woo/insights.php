<?php
/**
 * Gerçek veriye dayalı içgörüler: fiyat geçmişi (son 30 gün en düşük / fiyatı düştü), 30 günlük satış, çok satanlar.
 * Hiçbiri uydurma değildir; veri yoksa gösterilmez (spec 5A.1, 7A).
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Pricing;

defined( 'ABSPATH' ) || exit;

const PM_DB_VERSION = '7';

/** Tema tabloları (fiyat geçmişi + stok uyarıları). */
function pm_install_tables(): void {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$c = $wpdb->get_charset_collate();
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_price_history (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			product_id bigint(20) unsigned NOT NULL,
			price decimal(19,4) NOT NULL,
			regular decimal(19,4) NOT NULL DEFAULT 0,
			ts int(10) unsigned NOT NULL,
			PRIMARY KEY  (id),
			KEY product_ts (product_id, ts)
		) $c;"
	);
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_stock_alerts (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			product_id bigint(20) unsigned NOT NULL,
			email varchar(190) NOT NULL,
			consent_text varchar(255) NOT NULL,
			consent_at int(10) unsigned NOT NULL,
			token char(32) NOT NULL,
			created int(10) unsigned NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY product_email (product_id, email),
			KEY token (token)
		) $c;"
	);
	// Uyumlu / bağlantılı ürünler (kaynak: ürün meta _pm_related; bu tablo iki yönlü hızlı okuma içindir).
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_relations (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			product_id bigint(20) unsigned NOT NULL,
			related_id bigint(20) unsigned NOT NULL DEFAULT 0,
			related_sku varchar(100) NOT NULL DEFAULT '',
			grp varchar(40) NOT NULL DEFAULT '',
			label varchar(120) NOT NULL DEFAULT '',
			reverse_label varchar(120) NOT NULL DEFAULT '',
			pos smallint(5) unsigned NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			KEY product_id (product_id),
			KEY related_id (related_id),
			KEY related_sku (related_sku)
		) $c;"
	);
	// Bülten aboneleri (açık rıza kaydıyla; ayrılan satır RET kanıtı olarak tutulur, istenirse panelden silinir).
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_subscribers (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			email varchar(190) NOT NULL,
			status tinyint(1) NOT NULL DEFAULT 1,
			source varchar(40) NOT NULL DEFAULT '',
			consent_text varchar(255) NOT NULL,
			consent_at int(10) unsigned NOT NULL,
			unsub_at int(10) unsigned NOT NULL DEFAULT 0,
			token char(32) NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY email (email),
			KEY token (token),
			KEY status (status)
		) $c;"
	);
	// Tarayıcı bildirimi abonelikleri (uç nokta push servisinin adresidir). session_id YALNIZ ziyaretçi alışveriş
	// analizine de onay verdiyse dolar (eklentinin Canlı Alışveriş oturumu, `pm_push_session` filtresi); yoksa abonelik anonimdir.
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_push_subs (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			endpoint text NOT NULL,
			ep_hash char(40) NOT NULL,
			p256dh varchar(120) NOT NULL,
			auth varchar(40) NOT NULL,
			device varchar(10) NOT NULL DEFAULT 'desktop',
			created int(10) unsigned NOT NULL,
			last_seen int(10) unsigned NOT NULL DEFAULT 0,
			session_id varchar(64) NOT NULL DEFAULT '',
			PRIMARY KEY  (id),
			UNIQUE KEY ep_hash (ep_hash),
			KEY device (device),
			KEY session_id (session_id)
		) $c;"
	);
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_push_msgs (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			title varchar(120) NOT NULL,
			body varchar(255) NOT NULL DEFAULT '',
			url varchar(500) NOT NULL DEFAULT '',
			image varchar(500) NOT NULL DEFAULT '',
			audience varchar(10) NOT NULL DEFAULT 'all',
			targets longtext NULL,
			source varchar(20) NOT NULL DEFAULT 'manual',
			send_at int(10) unsigned NOT NULL,
			status varchar(12) NOT NULL DEFAULT 'scheduled',
			cursor_id bigint(20) unsigned NOT NULL DEFAULT 0,
			sent int(10) unsigned NOT NULL DEFAULT 0,
			failed int(10) unsigned NOT NULL DEFAULT 0,
			clicks int(10) unsigned NOT NULL DEFAULT 0,
			created int(10) unsigned NOT NULL,
			PRIMARY KEY  (id),
			KEY status_send (status, send_at)
		) $c;"
	);
	// Renk seçenekleri (addan otomatik aileler + PivoXML elle grupları _pm_color_*; inc/woo/color-variants.php yeniden hesaplar).
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_color_variants (
			product_id bigint(20) unsigned NOT NULL,
			grp char(32) NOT NULL,
			color varchar(60) NOT NULL,
			hex varchar(7) NOT NULL DEFAULT '',
			PRIMARY KEY  (product_id),
			KEY grp (grp)
		) $c;"
	);
	update_option( 'pm_db_version', PM_DB_VERSION, true );
	update_option( 'pm_cv_dirty', time(), false ); // tablo yeni: ilk hesap
}
add_action(
	'init',
	static function () {
		if ( get_option( 'pm_db_version' ) !== PM_DB_VERSION ) {
			pm_install_tables();
		}
	},
	5
);

/** Görüntülenen fiyat (KDV ayarına göre) — sayfada ve şemada görünenle aynı. */
function pm_display_price( WC_Product $p ): float {
	return (float) wc_get_price_to_display( $p );
}

/** Fiyat değişince geçmişe yaz (ilk görülen ürün için tohum). */
function pm_record_price( $product_id ): void {
	global $wpdb;
	$p = wc_get_product( $product_id );
	if ( ! $p || $p->is_type( 'variable' ) || '' === $p->get_price() ) {
		return;
	}
	$price = round( pm_display_price( $p ), 4 );
	$last  = $wpdb->get_var( $wpdb->prepare( "SELECT price FROM {$wpdb->prefix}pm_price_history WHERE product_id = %d ORDER BY ts DESC, id DESC LIMIT 1", $p->get_id() ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	if ( null !== $last && abs( (float) $last - $price ) < 0.005 ) {
		return;
	}
	$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prefix . 'pm_price_history',
		array( 'product_id' => $p->get_id(), 'price' => $price, 'regular' => round( (float) wc_get_price_to_display( $p, array( 'price' => (float) $p->get_regular_price() ) ), 4 ), 'ts' => time() ),
		array( '%d', '%f', '%f', '%d' )
	);
}
add_action( 'woocommerce_update_product', 'pm_record_price', 20 );
add_action( 'woocommerce_new_product', 'pm_record_price', 20 );

/** @return array<int,array{price:float,ts:int}> */
function pm_price_history( int $product_id ): array {
	global $wpdb;
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT price, ts FROM {$wpdb->prefix}pm_price_history WHERE product_id = %d AND ts > %d ORDER BY ts ASC, id ASC", $product_id, time() - 120 * DAY_IN_SECONDS ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return array_map( static fn( $r ) => array( 'price' => (float) $r['price'], 'ts' => (int) $r['ts'] ), (array) $rows );
}

/** Son 30 günün en düşük fiyatı (yalnız indirimdeyken anlamlı). Geçmiş yoksa null. */
function pm_price_lowest_30d( WC_Product $p ): ?float {
	$id = $p->get_id();
	return Cache::remember(
		'low30-' . $id . '-' . Cache::version( 'products' ),
		6 * HOUR_IN_SECONDS,
		static function () use ( $p, $id ) {
			$h = pm_price_history( $id );
			// İndirimden önceki 30 günün en düşüğü (indirimli fiyatın kendisi değil); öncesi bilinmiyorsa gösterilmez.
			return $h ? Pricing::prior_lowest_30d( $h, pm_display_price( $p ), time() ) : null;
		}
	);
}

function pm_price_dropped( WC_Product $p ): bool {
	$id = $p->get_id();
	return (bool) Cache::remember(
		'drop-' . $id . '-' . Cache::version( 'products' ),
		6 * HOUR_IN_SECONDS,
		static function () use ( $p, $id ) {
			$h = pm_price_history( $id );
			return count( $h ) > 1 && Pricing::dropped( $h, pm_display_price( $p ), time() );
		}
	);
}

/**
 * Son 30 günde satılan adet. Ödenmemiş/iptal/iade/başarısız/taslak dışındaki TÜM durumlar sayılır: eklentilerin
 * "Kargoya verildi", "Üretimde", "Hezarfen kargoda" gibi özel durumları da gerçek satıştır (yalnız processing/completed
 * sayılınca Lider'de satışların çoğu görünmüyordu).
 */
function pm_sales_30d( int $product_id ): int {
	global $wpdb;
	return (int) Cache::remember(
		'sales30b-' . $product_id,
		6 * HOUR_IN_SECONDS,
		static function () use ( $wpdb, $product_id ) {
			$table = $wpdb->prefix . 'wc_order_product_lookup';
			$stats = $wpdb->prefix . 'wc_order_stats';
			if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ) !== $table ) { // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				return 0;
			}
			return (int) $wpdb->get_var( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare(
					"SELECT COALESCE(SUM(l.product_qty),0) FROM {$table} l JOIN {$stats} s ON s.order_id = l.order_id
					WHERE l.product_id = %d AND l.date_created >= %s AND s.status NOT IN ('wc-pending','wc-failed','wc-cancelled','wc-refunded','wc-checkout-draft','wc-on-hold','wc-trash','trash','auto-draft')",
					$product_id,
					gmdate( 'Y-m-d H:i:s', time() - 30 * DAY_IN_SECONDS )
				)
			);
		}
	);
}

/** Birincil kategorisinde total_sales'e göre ilk 10'da mı? En az 5 satış şartı: küçük kategoride 1 satışlık ürün "çok satan" olmasın. */
function pm_is_best_seller( WC_Product $p ): bool {
	if ( (int) $p->get_total_sales() < 5 ) {
		return false;
	}
	$cats = $p->get_category_ids();
	if ( ! $cats ) {
		return false;
	}
	$cat = (int) end( $cats );
	$top = Cache::remember(
		'best-' . $cat . '-' . gmdate( 'Ymd' ),
		12 * HOUR_IN_SECONDS,
		static function () use ( $cat ) {
			return wc_get_products(
				array(
					'status'   => 'publish',
					'limit'    => 10,
					'orderby'  => 'meta_value_num',
					'meta_key' => 'total_sales', // phpcs:ignore WordPress.DB.SlowDBQuery
					'order'    => 'DESC',
					'return'   => 'ids',
					'category' => array( get_term( $cat )->slug ?? '' ),
				)
			);
		}
	);
	return in_array( $p->get_id(), (array) $top, true );
}

/**
 * Fiyatı düşen (indirimde OLMAYAN) üründe gösterilecek önceki fiyat: düşüşten önceki 30 günün en düşüğü — rozetin
 * dayandığı aynı rakam (Pricing::dropped). İndirimdeki üründe üstü çizili fiyat zaten gösterildiği için null.
 */
function pm_price_drop_ref( WC_Product $p ): ?float {
	if ( $p->is_on_sale() || $p->is_type( 'variable' ) || ! pm_price_dropped( $p ) ) {
		return null;
	}
	$ref = pm_price_lowest_30d( $p );
	return null !== $ref && $ref >= pm_display_price( $p ) * 1.01 ? $ref : null;
}

add_filter( 'pm_card_price_dropped', static fn( $v, $p ) => $v || pm_price_dropped( $p ), 10, 2 );
add_filter( 'pm_card_best_seller', static fn( $v, $p ) => $v || pm_is_best_seller( $p ), 10, 2 );

// Eski fiyat geçmişi kayıtlarını haftalık temizle (120 gün).
add_action(
	'init',
	static function () {
		if ( ! wp_next_scheduled( 'pm_weekly_cleanup' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'weekly', 'pm_weekly_cleanup' );
		}
	}
);
add_action(
	'pm_weekly_cleanup',
	static function () {
		global $wpdb;
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}pm_price_history WHERE ts < %d", time() - 120 * DAY_IN_SECONDS ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	}
);

/* ───────────── İndirim gösterimi: yasal referans fiyat ─────────────
 * Haksız Ticari Uygulamalar Yönetmeliği / AB Omnibus: indirim, indirimden önceki son 30 günün en düşük fiyatına
 * göre gösterilir. Referans fiyat yalnız fiyat geçmişi kaydımızdan (pm_price_history) kanıtlanabiliyorsa vardır;
 * yoksa ya da gerçek düşüş yoksa üstü çizili fiyat ve % oranı gösterilmez (sahte indirim olmaz).
 */
function pm_reference_price( WC_Product $p ): ?float {
	if ( ! $p->is_on_sale() || $p->is_type( 'variable' ) ) {
		return null;
	}
	$ref = pm_price_lowest_30d( $p );
	return null !== $ref && $ref > pm_display_price( $p ) * 1.001 ? $ref : null;
}

/** İndirim oranı (tam sayı %) ya da 0. */
function pm_discount_percent( WC_Product $p ): int {
	$ref = pm_reference_price( $p );
	return $ref ? (int) round( ( $ref - pm_display_price( $p ) ) / $ref * 100 ) : 0;
}

/**
 * Fiyat işaretlemesi: [%N] referans fiyat (üstü çizili) → güncel fiyat; $n > 1 ise paket toplamı (adet fiyatı × n).
 * Kanıtlanamayan indirim gösterilmez.
 */
function pm_price_markup( WC_Product $p, int $n = 1 ): string {
	$cur = pm_display_price( $p ) * $n;
	$ref = $p->is_on_sale() ? pm_reference_price( $p ) : null;
	if ( ! $ref ) {
		return wc_price( $cur ) . $p->get_price_suffix();
	}
	$ref *= $n;
	$pct  = (int) round( ( $ref - $cur ) / $ref * 100 );
	return '<span class="pm-disc">%' . $pct . '</span><del aria-hidden="true">' . wc_price( $ref ) . '</del> <span class="screen-reader-text">' . esc_html( pm_txt( 'price_ref_sr', array( 'fiyat' => wp_strip_all_tags( wc_price( $ref ) ) ) ) ) . '</span><ins>' . wc_price( $cur ) . '</ins>' . $p->get_price_suffix();
}

// Fiyat HTML'i (kart, ürün sayfası, vitrinler): [%N] referans fiyat (üstü çizili) → güncel fiyat.
add_filter(
	'woocommerce_get_price_html',
	static function ( $html, $p ) {
		if ( ! $p instanceof WC_Product || ! $p->is_on_sale() || $p->is_type( 'variable' ) || is_admin() ) {
			return $html;
		}
		return pm_price_markup( $p );
	},
	15,
	2
);

/*
 * Paketli ürün — "unit": adet fiyatının altında "En az 10 adet · Sepete 195,60 ₺ eklenir".
 * "total": her yerde paket toplamı gösterilir — sepete eklenen tutar budur ve Google'a giden
 * fiyatla aynıdır. Altında "10'lu paket · Adet fiyatı 19,56 ₺" notu. Ürün sayfasında "KDV dahil" (20) bunun ardından gelir.
 */
add_filter(
	'woocommerce_get_price_html',
	static function ( $html, $p ) {
		if ( '' === $html || ! $p instanceof WC_Product || ( is_admin() && ! wp_doing_ajax() ) ) {
			return $html;
		}
		$n = pm_pack_qty( $p );
		if ( $n < 2 ) {
			return $html;
		}
		$main = is_product() && get_queried_object_id() === $p->get_id() && doing_action( 'woocommerce_single_product_summary' );
		$vars = array( 'paket' => \Pivomart\Qty::pack_label( $n ), 'adet' => $n, 'birim' => wp_strip_all_tags( wc_price( pm_display_price( $p ) ) ), 'toplam' => wp_strip_all_tags( wc_price( pm_display_price( $p ) * $n ) ) );
		if ( 'unit' === pm_pack_mode() ) {
			// Adet fiyatı kalır; en az adet ve sepete eklenecek tutar fiyatın hemen altında açıkça yazar.
			$note = pm_txt( $main ? 'pack_unit_note_pd' : 'pack_unit_note', $vars );
			return $html . ( '' !== $note ? ' <small class="pm-pack pm-pack--unit">' . esc_html( $note ) . '</small>' : '' );
		}
		$note = pm_txt( $main ? 'pack_note_pd' : 'pack_note', $vars );
		return pm_price_markup( $p, $n ) . ( '' !== $note ? ' <small class="pm-pack">' . esc_html( $note ) . '</small>' : '' );
	},
	18,
	2
);

/* ───────────── Fiyat kaydı: her değişiklik (PivoXML içe aktarımı dahil) ───────────── */

// WooCommerce kaydı dışında doğrudan meta güncellemesiyle değişen fiyatlar da kaydedilsin (istek sonunda, tekil).
$pm_price_touched = array();
foreach ( array( 'added_post_meta', 'updated_post_meta' ) as $pm_h ) {
	add_action(
		$pm_h,
		static function ( $mid, $post_id, $key ) use ( &$pm_price_touched ) {
			if ( in_array( $key, array( '_price', '_sale_price', '_regular_price' ), true ) ) {
				$pm_price_touched[ (int) $post_id ] = true;
			}
		},
		10,
		3
	);
}
add_action(
	'shutdown',
	static function () use ( &$pm_price_touched ) {
		foreach ( array_keys( $pm_price_touched ) as $id ) {
			if ( 'product' === get_post_type( $id ) ) {
				pm_record_price( $id );
			}
		}
	}
);
// Zamanlanmış indirim başlangıç/bitişi (Woo zamanlayıcısı ürünü kaydeder → woocommerce_update_product yakalar).

/* Yönetim: ürün ekranında fiyat geçmişi (son 90 gün) + CSV dışa aktarım (denetim/talep için kanıt). */
add_action(
	'add_meta_boxes',
	static function () {
		add_meta_box(
			'pm-price-history',
			'Fiyat geçmişi (yasal kayıt)',
			static function ( $post ) {
				global $wpdb;
				$rows = $wpdb->get_results( $wpdb->prepare( "SELECT price, regular, ts FROM {$wpdb->prefix}pm_price_history WHERE product_id = %d AND ts > %d ORDER BY ts DESC LIMIT 60", $post->ID, time() - 90 * DAY_IN_SECONDS ), ARRAY_A ); // phpcs:ignore WordPress.DB
				if ( ! $rows ) {
					echo '<p>Henüz kayıt yok. Fiyat her değiştiğinde (KDV dahil gösterilen fiyat) tarihli olarak kaydedilir.</p>';
					return;
				}
				echo '<table class="widefat striped"><thead><tr><th>Tarih</th><th>Satış fiyatı</th><th>Normal fiyat</th></tr></thead><tbody>';
				foreach ( $rows as $r ) {
					echo '<tr><td>' . esc_html( wp_date( 'd.m.Y H:i', (int) $r['ts'] ) ) . '</td><td>' . wp_kses_post( wc_price( (float) $r['price'] ) ) . '</td><td>' . wp_kses_post( wc_price( (float) $r['regular'] ) ) . '</td></tr>';
				}
				echo '</tbody></table>';
				$url = wp_nonce_url( admin_url( 'admin-post.php?action=pm_price_csv&product=' . (int) $post->ID ), 'pm_price_csv' );
				echo '<p><a class="button" href="' . esc_url( $url ) . '">CSV indir (son 1 yıl)</a></p>';
			},
			'product',
			'side',
			'low'
		);
	}
);
add_action(
	'admin_post_pm_price_csv',
	static function () {
		check_admin_referer( 'pm_price_csv' );
		if ( ! current_user_can( 'edit_products' ) ) {
			wp_die( 'Yetki yok.', '', array( 'response' => 403 ) );
		}
		global $wpdb;
		$id   = absint( $_GET['product'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT price, regular, ts FROM {$wpdb->prefix}pm_price_history WHERE product_id = %d AND ts > %d ORDER BY ts ASC", $id, time() - 365 * DAY_IN_SECONDS ), ARRAY_A ); // phpcs:ignore WordPress.DB
		$p    = wc_get_product( $id );
		nocache_headers();
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="fiyat-gecmisi-' . $id . '.csv"' );
		$out = fopen( 'php://output', 'w' ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		fputcsv( $out, array( 'urun_id', 'sku', 'urun', 'tarih', 'satis_fiyati_kdv_dahil', 'normal_fiyat_kdv_dahil' ) );
		foreach ( $rows as $r ) {
			fputcsv( $out, array( $id, $p ? $p->get_sku() : '', $p ? $p->get_name() : '', wp_date( 'Y-m-d H:i:s', (int) $r['ts'] ), $r['price'], $r['regular'] ) );
		}
		fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		exit;
	}
);
