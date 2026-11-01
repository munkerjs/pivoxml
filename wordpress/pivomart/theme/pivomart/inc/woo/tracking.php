<?php
/**
 * Google ölçümü — GTM olmadan (Pivomart → Ölçüm):
 *  - GA4 e-ticaret: view_item, add_to_cart, begin_checkout, purchase (ürünler, tutar, KDV, kargo)
 *  - Google Ads: satın alma dönüşümü + gelişmiş dönüşümler (e-posta/telefon/ad-soyad SHA-256, sunucuda özetlenir)
 *  - İzin Modu v2: çerez şeridindeki seçime göre (varsayılan reddedilmiş; "Kabul et" ile güncellenir)
 *  - Satın alma dönüşümü sipariş başına bir kez (sayfa yenilense de tekrar gönderilmez)
 *  - gtag.js sayfa yüklendikten sonra boşta yüklenir (hız); sipariş tamamlandı sayfasında hemen yüklenir.
 *
 * Not: GTM4WP vb. ölçüm eklentisi açıkken burayı da açmak çift sayım yapar (yönetimde uyarı gösterilir).
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_gt_cfg(): array {
	$t = (array) Settings::get( 'tracking', array() );
	$c = array(
		'ga4'     => preg_match( '/^G-[A-Z0-9]{4,20}$/', (string) ( $t['ga4'] ?? '' ) ) ? $t['ga4'] : '',
		'ads'     => preg_match( '/^AW-\d{6,15}$/', (string) ( $t['ads'] ?? '' ) ) ? $t['ads'] : '',
		'label'   => preg_match( '/^[A-Za-z0-9_-]{4,64}$/', (string) ( $t['ads_label'] ?? '' ) ) ? $t['ads_label'] : '',
		'consent' => ! isset( $t['consent'] ) || ! empty( $t['consent'] ),
		'ec'      => ! isset( $t['enhanced'] ) || ! empty( $t['enhanced'] ),
	);
	$c['on'] = '' !== $c['ga4'] || '' !== $c['ads'];
	return $c;
}

/** GA4 ürün nesnesi (KDV dahil gösterilen fiyatla). */
function pm_gt_item( WC_Product $p, int $qty = 1, ?float $price = null ): array {
	$parent = $p->get_parent_id() ? wc_get_product( $p->get_parent_id() ) : $p;
	$cats   = wc_get_product_terms( $parent->get_id(), 'product_cat', array( 'fields' => 'names' ) );
	$brand  = function_exists( 'pm_display_brand' ) ? pm_display_brand( $parent ) : null;
	$item   = array(
		'item_id'   => $p->get_sku() ? $p->get_sku() : (string) $p->get_id(),
		'item_name' => wp_strip_all_tags( $p->get_name() ),
		'price'     => round( null !== $price ? $price : (float) wc_get_price_to_display( $p ), 2 ),
		'quantity'  => max( 1, $qty ),
	);
	if ( $brand ) {
		$item['item_brand'] = $brand['name'];
	}
	if ( $cats ) {
		$item['item_category'] = (string) $cats[0];
	}
	return $item;
}

/** Normalleştirip SHA-256 (Google gelişmiş dönüşümler biçimi). */
function pm_gt_hash( string $v ): string {
	return '' === $v ? '' : hash( 'sha256', $v );
}
function pm_gt_phone( string $phone, string $country ): string {
	$d = preg_replace( '/\D/', '', $phone );
	if ( '' === $d ) {
		return '';
	}
	if ( 'TR' === $country || '' === $country ) {
		$d = ltrim( $d, '0' );
		$d = 0 === strpos( $d, '90' ) && strlen( $d ) === 12 ? $d : '90' . $d;
	}
	return '+' . $d;
}

add_action(
	'wp_head',
	static function () {
		$c = pm_gt_cfg();
		if ( ! $c['on'] || is_admin() ) {
			return;
		}
		$main  = $c['ga4'] ? $c['ga4'] : $c['ads'];
		$now   = function_exists( 'is_order_received_page' ) && is_order_received_page();
		$lines = array();
		$lines[] = 'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}';
		if ( $c['consent'] ) {
			$lines[] = "(function(){var v=null;try{v=localStorage.getItem('pm_consent')}catch(e){}var a=v==='all'||v==='analytics'?'granted':'denied',m=v==='all'||v==='marketing'?'granted':'denied';gtag('consent','default',{ad_storage:m,ad_user_data:m,ad_personalization:m,analytics_storage:a,wait_for_update:500});})();";
		}
		$lines[] = "gtag('js',new Date());";
		if ( $c['ga4'] ) {
			$lines[] = 'gtag(' . wp_json_encode( 'config' ) . ',' . wp_json_encode( $c['ga4'] ) . ');';
		}
		if ( $c['ads'] ) {
			$lines[] = 'gtag(' . wp_json_encode( 'config' ) . ',' . wp_json_encode( $c['ads'] ) . ( $c['ec'] ? ',{allow_enhanced_conversions:true}' : '' ) . ');';
		}
		$lines[] = 'window.PMGT=' . wp_json_encode( array( 'currency' => get_woocommerce_currency() ) ) . ';';
		// gtag.js: normal sayfada yükleme bittikten sonra boşta (hız), sipariş tamamlandıda hemen.
		$src     = 'https://www.googletagmanager.com/gtag/js?id=' . rawurlencode( $main );
		$load    = "var s=document.createElement('script');s.async=1;s.src=" . wp_json_encode( $src ) . ';document.head.appendChild(s);';
		if ( $now ) {
			$lines[] = '(function(){' . $load . '})();';
		} elseif ( \Pivomart\Settings::get( 'perf.delay_tags', true ) ) {
			// Pivomart → Hız: ilk dokunuş/kaydırma/tuş ya da yüklemeden 5 sn sonra (açılışta işlemciyle yarışmasın). Olaylar
			// bu arada dataLayer kuyruğunda bekler, kaybolmaz.
			$lines[] = "(function(){var d=0,ev=['pointerdown','keydown','scroll','touchstart'],go=function(){if(d)return;d=1;ev.forEach(function(e){removeEventListener(e,go,{passive:true})});" . $load . "};ev.forEach(function(e){addEventListener(e,go,{passive:true})});addEventListener('load',function(){setTimeout(go,5000)});})();";
		} else {
			$lines[] = "window.addEventListener('load',function(){(window.requestIdleCallback||function(f){setTimeout(f,1500)})(function(){" . $load . "},{timeout:3500});});";
		}
		echo "<script>\n" . implode( "\n", $lines ) . "\n</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- değerler doğrulanmış/JSON kodlu.
	},
	1
);

/** Sayfa olayları (sunucuda üretilir): ürün görüntüleme, ödemeye başlama, satın alma. */
add_action(
	'wp_footer',
	static function () {
		$c = pm_gt_cfg();
		if ( ! $c['on'] || ! function_exists( 'WC' ) ) {
			return;
		}
		$cur = get_woocommerce_currency();
		$out = array();
		if ( is_product() ) {
			$p = wc_get_product( get_queried_object_id() );
			if ( $p ) {
				$it    = pm_gt_item( $p );
				$out[] = "gtag('event','view_item'," . wp_json_encode( array( 'currency' => $cur, 'value' => $it['price'], 'items' => array( $it ) ) ) . ');';
			}
		} elseif ( is_checkout() && ! is_order_received_page() && WC()->cart && ! WC()->cart->is_empty() ) {
			$items = array();
			foreach ( WC()->cart->get_cart() as $ci ) {
				if ( $ci['data'] instanceof WC_Product ) {
					$q       = (int) $ci['quantity'];
					$items[] = pm_gt_item( $ci['data'], $q, ( (float) $ci['line_subtotal'] + (float) $ci['line_subtotal_tax'] ) / max( 1, $q ) );
				}
			}
			$out[] = "gtag('event','begin_checkout'," . wp_json_encode( array( 'currency' => $cur, 'value' => round( (float) WC()->cart->get_total( 'edit' ), 2 ), 'items' => $items ) ) . ');';
		} elseif ( is_order_received_page() ) {
			$id  = absint( get_query_var( 'order-received' ) );
			$o   = $id ? wc_get_order( $id ) : null;
			$key = isset( $_GET['key'] ) ? sanitize_text_field( wp_unslash( $_GET['key'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
			if ( $o && hash_equals( $o->get_order_key(), $key ) && ! $o->get_meta( '_pm_gt_sent' ) && ! $o->has_status( array( 'failed', 'cancelled' ) ) ) {
				$items = array();
				foreach ( $o->get_items() as $it ) {
					$p = $it instanceof WC_Order_Item_Product ? $it->get_product() : null;
					if ( $p ) {
						$q       = (int) $it->get_quantity();
						$items[] = pm_gt_item( $p, $q, ( (float) $it->get_total() + (float) $it->get_total_tax() ) / max( 1, $q ) );
					}
				}
				$value = round( (float) $o->get_total(), 2 );
				if ( $c['ads'] && $c['ec'] ) {
					$ud      = array_filter(
						array(
							'sha256_email_address' => pm_gt_hash( strtolower( trim( (string) $o->get_billing_email() ) ) ),
							'sha256_phone_number'  => pm_gt_hash( pm_gt_phone( (string) $o->get_billing_phone(), (string) $o->get_billing_country() ) ),
							'address'              => array_filter(
								array(
									'sha256_first_name' => pm_gt_hash( mb_strtolower( trim( (string) $o->get_billing_first_name() ) ) ),
									'sha256_last_name'  => pm_gt_hash( mb_strtolower( trim( (string) $o->get_billing_last_name() ) ) ),
									'country'           => (string) $o->get_billing_country(),
									'postal_code'       => (string) $o->get_billing_postcode(),
								)
							),
						)
					);
					$out[]   = "gtag('set','user_data'," . wp_json_encode( $ud ) . ');';
				}
				$out[] = "gtag('event','purchase'," . wp_json_encode(
					array(
						'transaction_id' => (string) $o->get_order_number(),
						'currency'       => $o->get_currency(),
						'value'          => $value,
						'tax'            => round( (float) $o->get_total_tax(), 2 ),
						'shipping'       => round( (float) $o->get_shipping_total() + (float) $o->get_shipping_tax(), 2 ),
						'coupon'         => implode( ',', $o->get_coupon_codes() ),
						'items'          => $items,
					)
				) . ');';
				if ( $c['ads'] && $c['label'] ) {
					$out[] = "gtag('event','conversion'," . wp_json_encode( array( 'send_to' => $c['ads'] . '/' . $c['label'], 'value' => $value, 'currency' => $o->get_currency(), 'transaction_id' => (string) $o->get_order_number() ) ) . ');';
				}
				$o->update_meta_data( '_pm_gt_sent', time() );
				$o->save();
			}
		}
		if ( $out ) {
			echo "<script>\n" . implode( "\n", $out ) . "\n</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_json_encode.
		}
	},
	50
);

// Sepete ekleme (sayfa yenilenmeden): istemcideki sepet verisine GA4 ürün nesnesi eklenir.
add_filter(
	'pm_mini_cart_data',
	static function ( array $d ) {
		if ( ! pm_gt_cfg()['on'] || ! WC()->cart ) {
			return $d;
		}
		$byk = array();
		foreach ( WC()->cart->get_cart() as $k => $ci ) {
			if ( $ci['data'] instanceof WC_Product ) {
				$q         = (int) $ci['quantity'];
				$byk[ $k ] = pm_gt_item( $ci['data'], 1, ( (float) $ci['line_subtotal'] + (float) $ci['line_subtotal_tax'] ) / max( 1, $q ) );
			}
		}
		foreach ( $d['items'] as &$it ) {
			if ( isset( $byk[ $it['key'] ] ) ) {
				$it['ga'] = $byk[ $it['key'] ];
			}
		}
		return $d;
	},
	20
);

// Yönetim uyarısı: başka ölçüm eklentisiyle birlikte çift sayım.
add_action(
	'admin_notices',
	static function () {
		if ( pm_gt_cfg()['on'] && ( defined( 'GTM4WP_VERSION' ) || class_exists( 'GTM4WP' ) || function_exists( 'gtm4wp_wp_header_begin' ) ) && current_user_can( 'manage_options' ) ) {
			echo '<div class="notice notice-warning"><p><b>Pivomart ölçümü açık</b> ve GTM4WP eklentisi de etkin: satın alma ve dönüşümler iki kez sayılabilir. Birini kapatın.</p></div>';
		}
	}
);
