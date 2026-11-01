<?php
/**
 * Sepette ürün ilgi mesajları ("Son 7 günde 14 kişi sepetine ekledi", "Son 30 günde 120 adet satıldı",
 * "Stokta son 8 adet") — Pivomart → Sepet ve ödeme → "Sepette ilgi mesajları". Yalnız GERÇEK veri: sayılar
 * siparişlerden, stoktan ve isimsiz sayaçlardan gelir; eşiğin altındaki mesaj hiç gösterilmez (uydurma yok).
 *
 * Sayaç: {prefix}pm_pop — ürün başına günde tek satır (adds = sepete ekleyen kişi, wishes = favoriye ekleyen kişi).
 * Aynı ziyaretçi (IP) aynı ürün için pencere süresince bir kez sayılır (pm_count_once, nesne önbelleği) →
 * tekrar tıklamalar veritabanına gitmez. Kişisel veri saklanmaz.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

const PM_POP_ADD_DAYS  = 7;
const PM_POP_WISH_DAYS = 30;

function pm_pop_on(): bool {
	return (bool) Settings::get( 'cart.pop', false );
}

function pm_pop_install(): void {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	dbDelta(
		"CREATE TABLE {$wpdb->prefix}pm_pop (
			product_id bigint(20) unsigned NOT NULL,
			day date NOT NULL,
			adds int(10) unsigned NOT NULL DEFAULT 0,
			wishes int(10) unsigned NOT NULL DEFAULT 0,
			PRIMARY KEY  (product_id,day),
			KEY day (day)
		) {$wpdb->get_charset_collate()};"
	);
	update_option( 'pm_pop_db', '1', true );
}

/** Sayacı bir artır (kolon: adds | wishes). Ziyaretçi başına pencere süresince bir kez. */
function pm_pop_bump( int $product_id, string $col ): void {
	if ( $product_id < 1 || ! in_array( $col, array( 'adds', 'wishes' ), true ) || ! pm_pop_on() ) {
		return;
	}
	$days = 'adds' === $col ? PM_POP_ADD_DAYS : PM_POP_WISH_DAYS;
	if ( ! pm_count_once( 'pop-' . $col . '-' . $product_id, $days * DAY_IN_SECONDS ) ) {
		return;
	}
	if ( '1' !== get_option( 'pm_pop_db' ) ) {
		pm_pop_install();
	}
	global $wpdb;
	$wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prepare(
			"INSERT INTO {$wpdb->prefix}pm_pop (product_id, day, {$col}) VALUES (%d, %s, 1) ON DUPLICATE KEY UPDATE {$col} = {$col} + 1", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $col izin listesinden.
			$product_id,
			current_time( 'Y-m-d' )
		)
	);
}

/** Son N gündeki toplam (kolon izin listesinden). */
function pm_pop_sum( int $product_id, string $col, int $days ): int {
	global $wpdb;
	if ( '1' !== get_option( 'pm_pop_db' ) || ! in_array( $col, array( 'adds', 'wishes' ), true ) ) {
		return 0;
	}
	return (int) $wpdb->get_var( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prepare(
			"SELECT COALESCE(SUM({$col}),0) FROM {$wpdb->prefix}pm_pop WHERE product_id = %d AND day > %s", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$product_id,
			gmdate( 'Y-m-d', (int) current_time( 'timestamp' ) - $days * DAY_IN_SECONDS ) // phpcs:ignore WordPress.DateTime.CurrentTimeTimestamp.Requested
		)
	);
}

/**
 * Ürünün ilgi mesajları (eşiği geçenler; boş dizi = gösterme). Sayılar 15 dk önbellekte; stok canlı.
 *
 * @return string[]
 */
function pm_pop_lines( WC_Product $p ): array {
	if ( ! pm_pop_on() ) {
		return array();
	}
	$id  = $p->get_parent_id() ?: $p->get_id();
	$min = max( 1, (int) Settings::get( 'cart.pop_min', 3 ) );
	$n   = (array) Cache::remember(
		'pop-' . $id,
		15 * MINUTE_IN_SECONDS,
		static fn() => array(
			'adds'   => pm_pop_sum( $id, 'adds', PM_POP_ADD_DAYS ),
			'wishes' => pm_pop_sum( $id, 'wishes', PM_POP_WISH_DAYS ),
			'sold'   => function_exists( 'pm_sales_30d' ) ? pm_sales_30d( $id ) : 0,
		)
	);
	$out = array();
	if ( (int) $n['adds'] >= $min ) {
		$out[] = pm_txt( 'pop_adds', array( 'kisi' => number_format_i18n( (int) $n['adds'] ), 'gun' => PM_POP_ADD_DAYS ) );
	}
	if ( (int) $n['sold'] >= max( $min, (int) Settings::get( 'product.social_min', 5 ) ) ) {
		$out[] = pm_txt( 'pop_sold', array( 'adet' => number_format_i18n( (int) $n['sold'] ) ) );
	}
	if ( (int) $n['wishes'] >= $min ) {
		$out[] = pm_txt( 'pop_wish', array( 'kisi' => number_format_i18n( (int) $n['wishes'] ), 'gun' => PM_POP_WISH_DAYS ) );
	}
	// Az stok: yalnız stok takipli, ön siparişe kapalı ve gerçekten eşiğin altındaysa ("tükenmeden" ancak o zaman doğru).
	$q = $p->managing_stock() && ! $p->backorders_allowed() ? (int) $p->get_stock_quantity() : 0;
	if ( $q > 0 && $q <= (int) Settings::get( 'cart.pop_low', 10 ) ) {
		$out[] = pm_txt( 'pop_low', array( 'adet' => number_format_i18n( $q ) ) );
	}
	return array_values( array_filter( $out, static fn( $t ) => '' !== trim( (string) $t ) ) );
}

/** Dönen satır işaretlemesi (1 mesajsa sabit). */
function pm_pop_html( array $lines ): string {
	if ( ! $lines ) {
		return '';
	}
	$lines = array_slice( $lines, 0, 4 );
	$html  = '<span class="pm-pop" data-n="' . count( $lines ) . '"><span class="pm-pop__in">';
	foreach ( $lines as $l ) {
		$html .= '<span class="pm-pop__l">' . pm_icon( 'flame' ) . '<span>' . esc_html( $l ) . '</span></span>';
	}
	if ( count( $lines ) > 1 ) {
		// Kesintisiz döngü: ilk satırın kopyası sonda (animasyon oraya varınca başa sıçrar; ekran okuyucu okumaz).
		$html .= '<span class="pm-pop__l" aria-hidden="true">' . pm_icon( 'flame' ) . '<span>' . esc_html( $lines[0] ) . '</span></span>';
	}
	return $html . '</span></span>';
}

// Sayaçlar: sepete ekleme (her yol: ürün sayfası, liste, Store API) ve favoriye ekleme (REST, aşağıda).
add_action(
	'woocommerce_add_to_cart',
	static function ( $key, $product_id ) {
		pm_pop_bump( (int) $product_id, 'adds' );
	},
	20,
	2
);
add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'pivomart/v1',
			'/pop/wish',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true', // Herkese açık sayaç; ziyaretçi başına bir kez (pm_count_once).
				'args'                => array( 'id' => array( 'type' => 'integer', 'required' => true ) ),
				'callback'            => static function ( WP_REST_Request $r ) {
					$id = absint( $r->get_param( 'id' ) );
					$p  = $id ? wc_get_product( $id ) : null;
					if ( $p && 'publish' === $p->get_status() ) {
						pm_pop_bump( $p->get_parent_id() ?: $id, 'wishes' );
					}
					return new WP_REST_Response( null, 204 );
				},
			)
		);
	}
);

// Sepet sayfası: "Birim fiyat" satırının altında.
add_filter(
	'woocommerce_cart_item_price',
	static function ( $html, $ci ) {
		if ( ! is_cart() || empty( $ci['data'] ) || ! $ci['data'] instanceof WC_Product ) {
			return $html;
		}
		return $html . pm_pop_html( pm_pop_lines( $ci['data'] ) );
	},
	20,
	2
);

// Sağdan açılan sepet: satır verisine mesajlar (istemcide textContent ile basılır).
add_filter(
	'pm_mini_cart_data',
	static function ( array $data ) {
		if ( ! pm_pop_on() || empty( $data['items'] ) ) {
			return $data;
		}
		foreach ( $data['items'] as &$it ) {
			$p         = wc_get_product( (int) $it['id'] );
			$it['pop'] = $p ? pm_pop_lines( $p ) : array();
		}
		unset( $it );
		return $data;
	}
);

// Favori sayacı için istemci ayarı (yalnız özellik açıkken).
add_filter(
	'pm_js_config',
	static function ( array $cfg ) {
		if ( pm_pop_on() ) {
			$cfg['popWish'] = rest_url( 'pivomart/v1/pop/wish' );
		}
		return $cfg;
	}
);
