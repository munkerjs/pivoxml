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

const PM_DB_VERSION = '2';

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
	update_option( 'pm_db_version', PM_DB_VERSION, true );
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

/** Son 30 günde satılan adet (tamamlanan/işlenen siparişler). */
function pm_sales_30d( int $product_id ): int {
	global $wpdb;
	return (int) Cache::remember(
		'sales30-' . $product_id,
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
					WHERE l.product_id = %d AND l.date_created >= %s AND s.status IN ('wc-completed','wc-processing')",
					$product_id,
					gmdate( 'Y-m-d H:i:s', time() - 30 * DAY_IN_SECONDS )
				)
			);
		}
	);
}

/** Birincil kategorisinde total_sales'e göre ilk 10'da mı? (satış yoksa hiç) */
function pm_is_best_seller( WC_Product $p ): bool {
	if ( (int) $p->get_total_sales() <= 0 ) {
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
