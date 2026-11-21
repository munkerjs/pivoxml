<?php
/**
 * Müşteri tarafı (≥0.74.0):
 *  1) Üyelikte KVKK/Gizlilik onayı (zorunlu) + kampanya izni (isteğe bağlı, işaretsiz gelir). Ödeme sayfasında da
 *     isteğe bağlı kampanya izni. Kampanya izni VST_Marketing_Contacts tablosuna yazılır (kaynak: register / checkout).
 *  2) Kurumsal müşteri tipleri: PivoXML panelinde tanımlanan tipler (% indirim + kapsam: tüm ürünler ya da seçili
 *     kategori / marka / SKU) ve e-posta → tip atamaları `vst_customer_tiers` seçeneğinde. İndirim YALNIZ giriş
 *     yapmış ve hesap e-postası atanmış kullanıcıya, sepette ürün fiyatına uygulanır (misafir e-postası yazarak
 *     indirim alınamaz).
 *  3) Panel uçları: müşteri özeti (son aktiflik, kayıt tarihi, sepet, izin, tip), kampanya izinli liste, tip kaydı.
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

final class VST_Customers {
	const OPTION = 'vst_customer_tiers';
	const KVKK_TEXT = 'KVKK Aydınlatma Metni\'ni ve Gizlilik Politikası\'nı okudum.';
	const MARKETING_TEXT = 'Kampanya ve yeniliklerden e-posta ile haberdar olmak istiyorum. İznimi dilediğim zaman geri çekebilirim.';

	public static function hooks() {
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		// Üyelik formu (Hesabım > Üye ol).
		add_action( 'woocommerce_register_form', array( __CLASS__, 'register_fields' ), 20 );
		add_filter( 'woocommerce_registration_errors', array( __CLASS__, 'register_validate' ), 10, 3 );
		add_action( 'woocommerce_created_customer', array( __CLASS__, 'register_save' ), 10, 1 );
		// Ödeme sayfası: isteğe bağlı kampanya izni (sözleşme onaylarının altında).
		add_action( 'woocommerce_review_order_before_submit', array( __CLASS__, 'checkout_field' ), 30 );
		add_action( 'woocommerce_checkout_order_processed', array( __CLASS__, 'checkout_save' ), 30, 3 );
		// Kurumsal indirim: paket fiyatlarından (öncelik 20) SONRA.
		add_action( 'woocommerce_before_calculate_totals', array( __CLASS__, 'apply_tier' ), 30 );
		add_filter( 'woocommerce_get_item_data', array( __CLASS__, 'item_data' ), 20, 2 );
		add_filter( 'woocommerce_get_price_html', array( __CLASS__, 'price_html' ), 50, 2 );
	}

	/* ───────────────────────── Onaylar ───────────────────────── */

	private static function privacy_link() {
		$url = get_privacy_policy_url();
		return $url ? ' <a href="' . esc_url( $url ) . '" target="_blank" rel="noopener">Gizlilik Politikası</a>' : '';
	}

	/** Pivomart kendi üyelik sözleşmesi/KVKK satırını basıyor → orada KVKK kutusu tekrarlanmaz (yalnız kampanya izni). */
	private static function theme_handles_kvkk() {
		return function_exists( 'pm_account_page_link' );
	}

	public static function register_fields() {
		if ( ! self::theme_handles_kvkk() ) {
			echo '<p class="form-row form-row-wide vst-consent"><label class="woocommerce-form__label woocommerce-form__label-for-checkbox"><input type="checkbox" class="woocommerce-form__input-checkbox" name="vst_kvkk" value="1" required> <span>' . esc_html( self::KVKK_TEXT ) . '</span>' . wp_kses_post( self::privacy_link() ) . ' <span class="required">*</span></label></p>';
		}
		echo '<p class="form-row form-row-wide vst-consent"><label class="woocommerce-form__label woocommerce-form__label-for-checkbox"><input type="checkbox" class="woocommerce-form__input-checkbox" name="vst_marketing" value="1"> <span>' . esc_html( self::MARKETING_TEXT ) . '</span></label></p>';
	}

	public static function register_validate( $errors, $username, $email ) {
		// Ödeme sayfasında hesap açılırken bu form yok → yalnız Hesabım üyelik formunda zorunlu.
		if ( ! self::theme_handles_kvkk() && isset( $_POST['woocommerce-register-nonce'] ) && empty( $_POST['vst_kvkk'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$errors->add( 'vst_kvkk', 'Üye olmak için KVKK Aydınlatma Metni ve Gizlilik Politikası onayı gereklidir.' );
		}
		return $errors;
	}

	public static function register_save( $user_id ) {
		if ( ! empty( $_POST['vst_kvkk'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			update_user_meta( $user_id, 'vst_kvkk_accepted_at', current_time( 'mysql', true ) );
		}
		if ( ! empty( $_POST['vst_marketing'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$u = get_userdata( $user_id );
			if ( $u && $u->user_email ) { VST_Marketing_Contacts::add_consent( $u->user_email, 'register', self::MARKETING_TEXT ); }
		}
	}

	public static function checkout_field() {
		$email = is_user_logged_in() ? wp_get_current_user()->user_email : '';
		if ( $email && 'subscribed' === VST_Marketing_Contacts::status_of( $email ) ) { return; } // zaten izinli
		echo '<p class="form-row form-row-wide vst-consent"><label class="woocommerce-form__label woocommerce-form__label-for-checkbox checkbox"><input type="checkbox" class="woocommerce-form__input-checkbox input-checkbox" name="vst_marketing" value="1"> <span>' . esc_html( self::MARKETING_TEXT ) . '</span></label></p>';
	}

	public static function checkout_save( $order_id, $posted, $order ) {
		if ( empty( $_POST['vst_marketing'] ) || ! $order instanceof WC_Order ) { return; } // phpcs:ignore WordPress.Security.NonceVerification
		$email = $order->get_billing_email();
		if ( $email ) { VST_Marketing_Contacts::add_consent( $email, 'checkout', self::MARKETING_TEXT ); }
	}

	/* ───────────────────────── Kurumsal tipler ───────────────────────── */

	/** @return array{tiers: array<int,array>, assignments: array<string,string>} */
	public static function config() {
		$c = get_option( self::OPTION, array() );
		return array(
			'tiers'       => isset( $c['tiers'] ) && is_array( $c['tiers'] ) ? $c['tiers'] : array(),
			'assignments' => isset( $c['assignments'] ) && is_array( $c['assignments'] ) ? $c['assignments'] : array(),
		);
	}

	/** Giriş yapmış kullanıcının tipi (yoksa null). Hesap e-postasıyla eşleşir. */
	private static function current_tier() {
		static $memo = false;
		if ( false !== $memo ) { return $memo; }
		$memo = null;
		if ( ! is_user_logged_in() ) { return null; }
		$email = strtolower( trim( (string) wp_get_current_user()->user_email ) );
		$c     = self::config();
		if ( ! $email || empty( $c['assignments'][ $email ] ) ) { return null; }
		foreach ( $c['tiers'] as $t ) {
			if ( isset( $t['id'] ) && (string) $t['id'] === (string) $c['assignments'][ $email ] && (float) ( $t['percent'] ?? 0 ) > 0 ) {
				$memo = $t;
				break;
			}
		}
		return $memo;
	}

	/** Ürün tipin kapsamında mı? Kategori adı (üst kategoriler dahil), marka (_vst_brand / marka taksonomisi), SKU. */
	public static function in_scope( $tier, $product ) {
		if ( ! $product instanceof WC_Product ) { return false; }
		if ( ! empty( $tier['all'] ) ) { return true; }
		$parent = $product->get_parent_id() ? wc_get_product( $product->get_parent_id() ) : $product;
		if ( ! $parent ) { $parent = $product; }
		$skus = array_map( 'strtolower', (array) ( $tier['skus'] ?? array() ) );
		if ( $skus && ( in_array( strtolower( (string) $product->get_sku() ), $skus, true ) || in_array( strtolower( (string) $parent->get_sku() ), $skus, true ) ) ) { return true; }
		$cats = array_map( array( __CLASS__, 'norm' ), (array) ( $tier['categories'] ?? array() ) );
		if ( $cats ) {
			$ids = wc_get_product_term_ids( $parent->get_id(), 'product_cat' );
			foreach ( $ids as $id ) {
				foreach ( array_merge( array( $id ), get_ancestors( $id, 'product_cat', 'taxonomy' ) ) as $tid ) {
					$term = get_term( $tid, 'product_cat' );
					if ( $term && ! is_wp_error( $term ) && in_array( self::norm( $term->name ), $cats, true ) ) { return true; }
				}
			}
		}
		$brands = array_map( array( __CLASS__, 'norm' ), (array) ( $tier['brands'] ?? array() ) );
		if ( $brands ) {
			$names = array( (string) $parent->get_meta( '_vst_brand' ) );
			foreach ( array( 'product_brand', 'pwb-brand', 'yith_product_brand', 'pa_marka', 'pa_brand' ) as $tax ) {
				if ( taxonomy_exists( $tax ) ) {
					$terms = get_the_terms( $parent->get_id(), $tax );
					if ( is_array( $terms ) ) { foreach ( $terms as $t ) { $names[] = $t->name; } }
				}
			}
			foreach ( $names as $n ) { if ( '' !== $n && in_array( self::norm( $n ), $brands, true ) ) { return true; } }
		}
		return false;
	}

	private static function norm( $s ) {
		return function_exists( 'mb_strtolower' ) ? mb_strtolower( trim( (string) $s ), 'UTF-8' ) : strtolower( trim( (string) $s ) );
	}

	/** Sepette kapsamdaki ürünlerin fiyatını % düşür. Hesap aynı istekte birden çok kez koşabilir → taban fiyat saklanır. */
	public static function apply_tier( $cart ) {
		if ( is_admin() && ! wp_doing_ajax() ) { return; }
		$tier = self::current_tier();
		if ( ! $tier || ! $cart ) { return; }
		$pct = min( 90, max( 0, (float) $tier['percent'] ) );
		foreach ( $cart->get_cart() as $key => $item ) {
			$p = $item['data'] ?? null;
			if ( ! $p instanceof WC_Product || ! self::in_scope( $tier, $p ) ) { continue; }
			$current = (float) $p->get_price( 'edit' );
			// Paket fiyatı vb. her turda yeniden yazılıyorsa (current ≠ son uyguladığımız) yeni taban odur.
			$applied = $item['vst_ctier_applied'] ?? null;
			$base    = ( null !== $applied && abs( $current - (float) $applied ) < 0.0001 ) ? (float) $item['vst_ctier_base'] : $current;
			if ( $base <= 0 ) { continue; }
			$new = round( $base * ( 1 - $pct / 100 ), wc_get_price_decimals() );
			$p->set_price( $new );
			$cart->cart_contents[ $key ]['vst_ctier']         = $pct;
			$cart->cart_contents[ $key ]['vst_ctier_base']    = $base;
			$cart->cart_contents[ $key ]['vst_ctier_applied'] = $new;
		}
	}

	public static function item_data( $data, $item ) {
		if ( ! empty( $item['vst_ctier'] ) ) {
			$data[] = array( 'key' => 'Kurumsal indirim', 'value' => '%' . wc_format_localized_decimal( $item['vst_ctier'] ) );
		}
		return $data;
	}

	/** Ürün sayfasında / listede: tipi olan kullanıcıya kendi fiyatı da gösterilir. */
	public static function price_html( $html, $product ) {
		if ( is_admin() || ! $product instanceof WC_Product || '' === $html ) { return $html; }
		$tier = self::current_tier();
		if ( ! $tier || ! self::in_scope( $tier, $product ) || $product->is_type( 'variable' ) ) { return $html; }
		$price = (float) wc_get_price_to_display( $product );
		if ( $price <= 0 ) { return $html; }
		$pct = min( 90, max( 0, (float) $tier['percent'] ) );
		return $html . '<span class="vst-tier-price" style="display:block;font-size:.85em">Size özel (%' . esc_html( wc_format_localized_decimal( $pct ) ) . '): ' . wp_kses_post( wc_price( $price * ( 1 - $pct / 100 ) ) ) . '</span>';
	}

	/* ───────────────────────── Panel uçları ───────────────────────── */

	public static function permission() { return current_user_can( 'manage_options' ); }

	public static function routes() {
		$p = array( __CLASS__, 'permission' );
		register_rest_route( VST_REST_NS, '/customers/insight', array( 'methods' => 'GET', 'callback' => array( __CLASS__, 'insight' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/customers/consents', array( 'methods' => 'GET', 'callback' => array( __CLASS__, 'consents' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/customers/activity', array( 'methods' => 'GET', 'callback' => array( __CLASS__, 'activity' ), 'permission_callback' => $p ) );
		register_rest_route( VST_REST_NS, '/customers/tiers', array( 'methods' => 'PUT', 'callback' => array( __CLASS__, 'save_tiers' ), 'permission_callback' => $p ) );
	}

	/** Müşteri özeti: hesap (kayıt, son aktiflik), sepet, kampanya izni, KVKK onayı, kayıtlı adresler. */
	public static function insight( WP_REST_Request $r ) {
		$email = VST_Marketing_Contacts::normalize_email( (string) $r->get_param( 'email' ) );
		if ( ! $email ) { return new WP_Error( 'vst_email', 'Geçerli e-posta gerekli.', array( 'status' => 400 ) ); }
		$out  = array( 'email' => $email, 'account' => null, 'cart' => null, 'consent' => VST_Marketing_Contacts::status_of( $email ), 'tier' => null );
		$c    = self::config();
		$out['tier'] = isset( $c['assignments'][ $email ] ) ? (string) $c['assignments'][ $email ] : null;
		$user = get_user_by( 'email', $email );
		if ( ! $user ) { return rest_ensure_response( $out ); }
		$last = (int) get_user_meta( $user->ID, 'wc_last_active', true );
		$cust = class_exists( 'WC_Customer' ) ? new WC_Customer( $user->ID ) : null;
		$addr = static function ( $c, $type ) {
			if ( ! $c ) { return null; }
			$g = static function ( $k ) use ( $c, $type ) { $m = "get_{$type}_{$k}"; return method_exists( $c, $m ) ? (string) $c->$m() : ''; };
			return array( 'first_name' => $g( 'first_name' ), 'last_name' => $g( 'last_name' ), 'company' => $g( 'company' ), 'address_1' => $g( 'address_1' ),
				'address_2' => $g( 'address_2' ), 'city' => $g( 'city' ), 'state' => $g( 'state' ), 'postcode' => $g( 'postcode' ), 'phone' => $g( 'phone' ) );
		};
		$out['account'] = array(
			'id'          => $user->ID,
			'registered'  => mysql2date( 'c', $user->user_registered, false ),
			'last_active' => $last ? gmdate( 'c', $last ) : null,
			'kvkk_at'     => (string) get_user_meta( $user->ID, 'vst_kvkk_accepted_at', true ) ?: null,
			'billing'     => $addr( $cust, 'billing' ),
			'shipping'    => $addr( $cust, 'shipping' ),
		);
		$out['cart'] = self::cart_of( $user->ID );
		return rest_ensure_response( $out );
	}

	/** Kullanıcının sepeti: önce oturum tablosu (güncel), yoksa kalıcı sepet. */
	private static function cart_of( $user_id ) {
		global $wpdb;
		$cart = null; $updated = null;
		$row  = $wpdb->get_row( $wpdb->prepare( "SELECT session_value, session_expiry FROM {$wpdb->prefix}woocommerce_sessions WHERE session_key = %s", (string) $user_id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		if ( $row ) {
			$s = maybe_unserialize( $row->session_value );
			if ( is_array( $s ) && ! empty( $s['cart'] ) ) { $cart = maybe_unserialize( $s['cart'] ); }
			// Oturum süresi 48 sa: bitişten 48 sa geri = son oturum güncellemesi (yaklaşık).
			$updated = $row->session_expiry ? gmdate( 'c', (int) $row->session_expiry - 2 * DAY_IN_SECONDS ) : null;
		}
		if ( ! is_array( $cart ) || ! $cart ) {
			$p    = get_user_meta( $user_id, '_woocommerce_persistent_cart_' . get_current_blog_id(), true );
			$cart = is_array( $p ) && ! empty( $p['cart'] ) ? $p['cart'] : array();
			$updated = null;
		}
		$items = array(); $total = 0.0;
		foreach ( (array) $cart as $it ) {
			$pid = (int) ( $it['variation_id'] ?? 0 ) ?: (int) ( $it['product_id'] ?? 0 );
			$pr  = $pid ? wc_get_product( $pid ) : null;
			if ( ! $pr ) { continue; }
			$qty  = max( 1, (int) ( $it['quantity'] ?? 1 ) );
			$line = isset( $it['line_total'] ) ? (float) $it['line_total'] + (float) ( $it['line_tax'] ?? 0 ) : (float) wc_get_price_to_display( $pr ) * $qty;
			$total += $line;
			$items[] = array( 'name' => $pr->get_name(), 'sku' => $pr->get_sku(), 'qty' => $qty, 'total' => round( $line, 2 ), 'url' => get_permalink( $pr->get_parent_id() ?: $pr->get_id() ) );
		}
		return array( 'count' => count( $items ), 'total' => round( $total, 2 ), 'currency' => get_woocommerce_currency(), 'updated' => $updated, 'items' => array_slice( $items, 0, 50 ) );
	}

	/**
	 * Üye listesi (≥0.75.0): e-posta, ad, telefon, kayıt, son aktiflik, sepet özeti. Yönetici/mağaza yöneticisi hariç.
	 * Sayfalı (ID sırasıyla); PivoXML worker'ı periyodik çeker (Müşteriler süzgeçleri: sepeti dolu / son aktiflik / siparişsiz üye).
	 */
	public static function activity( WP_REST_Request $r ) {
		global $wpdb;
		$page = max( 1, (int) $r->get_param( 'page' ) );
		$per  = min( 500, max( 1, (int) ( $r->get_param( 'per_page' ) ?: 200 ) ) );
		$q    = new WP_User_Query( array(
			'role__not_in' => array( 'administrator', 'shop_manager', 'editor', 'author' ),
			'orderby'      => 'ID', 'order' => 'ASC', 'number' => $per, 'paged' => $page, 'count_total' => true,
			'fields'       => array( 'ID', 'user_email', 'display_name', 'user_registered' ),
		) );
		$users = (array) $q->get_results();
		$ids   = array_map( static function ( $u ) { return (int) $u->ID; }, $users );
		$sess  = array();
		if ( $ids ) {
			$rows = $wpdb->get_results( "SELECT session_key, session_value, session_expiry FROM {$wpdb->prefix}woocommerce_sessions WHERE session_key IN ('" . implode( "','", array_map( 'strval', $ids ) ) . "')" ); // phpcs:ignore WordPress.DB
			foreach ( (array) $rows as $row ) { $sess[ (string) $row->session_key ] = $row; }
		}
		$items = array();
		foreach ( $users as $u ) {
			$uid  = (int) $u->ID;
			$last = (int) get_user_meta( $uid, 'wc_last_active', true );
			$cart = null; $updated = null;
			if ( isset( $sess[ (string) $uid ] ) ) {
				$s = maybe_unserialize( $sess[ (string) $uid ]->session_value );
				if ( is_array( $s ) && ! empty( $s['cart'] ) ) { $cart = maybe_unserialize( $s['cart'] ); }
				$updated = $sess[ (string) $uid ]->session_expiry ? gmdate( 'c', (int) $sess[ (string) $uid ]->session_expiry - 2 * DAY_IN_SECONDS ) : null;
			}
			if ( ! is_array( $cart ) || ! $cart ) {
				$p = get_user_meta( $uid, '_woocommerce_persistent_cart_' . get_current_blog_id(), true );
				$cart = is_array( $p ) && ! empty( $p['cart'] ) ? $p['cart'] : array();
				$updated = null;
			}
			$count = 0; $total = 0.0;
			foreach ( (array) $cart as $it ) {
				$qty = max( 1, (int) ( $it['quantity'] ?? 1 ) );
				if ( isset( $it['line_total'] ) ) {
					$total += (float) $it['line_total'] + (float) ( $it['line_tax'] ?? 0 );
				} else {
					$pid = (int) ( $it['variation_id'] ?? 0 ) ?: (int) ( $it['product_id'] ?? 0 );
					$pr  = $pid ? wc_get_product( $pid ) : null;
					if ( ! $pr ) { continue; }
					$total += (float) wc_get_price_to_display( $pr ) * $qty;
				}
				$count++;
			}
			$first = (string) get_user_meta( $uid, 'billing_first_name', true );
			$lastn = (string) get_user_meta( $uid, 'billing_last_name', true );
			$name  = trim( $first . ' ' . $lastn );
			$items[] = array(
				'id'          => $uid,
				'email'       => strtolower( (string) $u->user_email ),
				'name'        => $name !== '' ? $name : (string) $u->display_name,
				'phone'       => (string) get_user_meta( $uid, 'billing_phone', true ),
				'registered'  => mysql2date( 'c', $u->user_registered, false ),
				'last_active' => $last ? gmdate( 'c', $last ) : null,
				'cart_count'  => $count,
				'cart_total'  => round( $total, 2 ),
				'cart_updated' => $count ? $updated : null,
			);
		}
		return rest_ensure_response( array( 'page' => $page, 'per_page' => $per, 'total' => (int) $q->get_total(), 'items' => $items ) );
	}

	/** Kampanya izni veren (izni geri çekmemiş) kişiler. */
	public static function consents( WP_REST_Request $r ) {
		$page = max( 1, (int) $r->get_param( 'page' ) );
		$per  = min( 5000, max( 1, (int) ( $r->get_param( 'per_page' ) ?: 500 ) ) );
		return rest_ensure_response( VST_Marketing_Contacts::list_subscribed( $page, $per ) );
	}

	/** Panel tipleri + atamaları yazar (tamamı; eski kayıt ezilir). */
	public static function save_tiers( WP_REST_Request $r ) {
		$b     = $r->get_json_params();
		$tiers = array();
		foreach ( (array) ( $b['tiers'] ?? array() ) as $t ) {
			if ( ! is_array( $t ) || empty( $t['id'] ) ) { continue; }
			$list    = static function ( $v ) { return array_values( array_filter( array_map( static function ( $x ) { return sanitize_text_field( (string) $x ); }, (array) $v ), 'strlen' ) ); };
			$tiers[] = array(
				'id'         => sanitize_key( (string) $t['id'] ),
				'name'       => sanitize_text_field( (string) ( $t['name'] ?? '' ) ),
				'percent'    => min( 90, max( 0, (float) ( $t['percent'] ?? 0 ) ) ),
				'all'        => ! empty( $t['all'] ),
				'categories' => $list( $t['categories'] ?? array() ),
				'brands'     => $list( $t['brands'] ?? array() ),
				'skus'       => $list( $t['skus'] ?? array() ),
			);
		}
		$assign = array();
		foreach ( (array) ( $b['assignments'] ?? array() ) as $email => $tid ) {
			$e = VST_Marketing_Contacts::normalize_email( (string) $email );
			if ( $e && is_string( $tid ) && '' !== $tid ) { $assign[ $e ] = sanitize_key( $tid ); }
		}
		update_option( self::OPTION, array( 'tiers' => $tiers, 'assignments' => $assign ), false );
		return rest_ensure_response( array( 'ok' => true, 'tiers' => count( $tiers ), 'assignments' => count( $assign ) ) );
	}
}
