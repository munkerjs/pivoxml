<?php
/**
 * Kampanyalar: tek noktadan yönetim (Pivomart → Kampanyalar).
 *
 * Her kampanya bir yazıdır (pm_campaign): başlık, banner (öne çıkan görsel), kısa açıklama (özet), kullanım
 * şartları (içerik), geçerlilik (başlangıç/bitiş, günler) ve kural (inc/core/CampaignRules.php).
 * Adresler: /kampanyalar/ (kartlar), /kampanya/<ad>/ (detay: şartlar + ürünler).
 *
 * Sepette uygulama:
 *  - İndirimler: "Kampanya: <başlık>" adlı eksi ücret satırı (KDV oranına göre dağıtılır) — sipariş ve faturada görünür.
 *  - Hediyeler: hediye ürün sepete 0 ₺ olarak kendiliğinden eklenir, koşul bozulunca kalkar; adedi değiştirilemez.
 *  - "Ürüne özel sepette %" kampanyası ürün fiyatını DEĞİŞTİRMEZ (üstü çizili fiyat yok) → fiyat kaydı/yönetmelik
 *    açısından temiz; ürün sayfasında "Sepette %Y indirim" bilgisi gösterilir.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\CampaignRules;

defined( 'ABSPATH' ) || exit;

const PM_CAMPAIGN = 'pm_campaign';

add_action(
	'init',
	static function () {
		register_post_type(
			PM_CAMPAIGN,
			array(
				'labels'       => array(
					'name'          => 'Kampanyalar',
					'singular_name' => 'Kampanya',
					'add_new'       => 'Yeni kampanya',
					'add_new_item'  => 'Yeni kampanya',
					'edit_item'     => 'Kampanyayı düzenle',
					'all_items'     => 'Kampanyalar',
				),
				'public'       => true,
				'show_in_menu' => 'pivomart',
				'show_in_rest' => true,
				'has_archive'  => 'kampanyalar',
				'rewrite'      => array( 'slug' => 'kampanya', 'with_front' => false ),
				'supports'     => array( 'title', 'editor', 'excerpt', 'thumbnail', 'page-attributes', 'revisions' ),
				'menu_icon'    => 'dashicons-megaphone',
				'capabilities' => pm_cpt_caps( 'manage_woocommerce' ),
				'map_meta_cap' => true,
			)
		);
	}
);
add_action( 'after_switch_theme', 'flush_rewrite_rules' );

/** Kampanya verisi (meta → dizi). */
function pm_campaign( int $id ): array {
	$m    = static fn( $k, $d = '' ) => get_post_meta( $id, '_pmc_' . $k, true ) ?: $d;
	$ints = static fn( $v ) => array_values( array_filter( array_map( 'absint', (array) $v ) ) );
	return array(
		'id'       => $id,
		'title'    => get_the_title( $id ),
		'type'     => in_array( $m( 'type', 'info' ), CampaignRules::TYPES, true ) ? $m( 'type', 'info' ) : 'info',
		'start'    => (int) $m( 'start', 0 ),
		'end'      => (int) $m( 'end', 0 ),
		'days'     => $ints( $m( 'days', array() ) ),
		'products' => $ints( $m( 'products', array() ) ),
		'cats'     => $ints( $m( 'cats', array() ) ),
		'n'        => (int) $m( 'n', 3 ),
		'm'        => (int) $m( 'm', 2 ),
		'qty_x'    => (int) $m( 'qty_x', 1 ),
		'gift'     => (int) $m( 'gift', 0 ),
		'min'      => (float) $m( 'min', 0 ),
		'amount'   => (float) $m( 'amount', 0 ),
		'percent'  => (float) $m( 'percent', 0 ),
		'valid_days' => (int) $m( 'valid_days', 30 ),
	);
}

/** Yayındaki ve şu an geçerli kampanyalar (istek içi bellek). */
function pm_active_campaigns(): array {
	static $mem = null;
	if ( null !== $mem ) {
		return $mem;
	}
	$ids = get_posts( array( 'post_type' => PM_CAMPAIGN, 'post_status' => 'publish', 'posts_per_page' => 50, 'fields' => 'ids', 'orderby' => 'menu_order date', 'order' => 'ASC', 'no_found_rows' => true ) );
	$now = time();
	$wd  = (int) wp_date( 'N', $now );
	$mem = array();
	foreach ( $ids as $id ) {
		$c = pm_campaign( (int) $id );
		if ( CampaignRules::is_active( $c, $now, $wd ) ) {
			$mem[] = $c;
		}
	}
	return $mem;
}

/** Ürün kampanyaya uygun mu (ürün/kategori boşsa tüm ürünler). Hediye ürünün kendisi sayılmaz. */
function pm_campaign_eligible( array $c, WC_Product $p ): bool {
	$pid = $p->get_parent_id() ? $p->get_parent_id() : $p->get_id();
	if ( $c['gift'] && $pid === $c['gift'] ) {
		return false;
	}
	if ( ! $c['products'] && ! $c['cats'] ) {
		return true;
	}
	if ( in_array( $pid, $c['products'], true ) ) {
		return true;
	}
	if ( $c['cats'] ) {
		$terms = wc_get_product_term_ids( $pid, 'product_cat' );
		foreach ( $c['cats'] as $cat ) {
			if ( in_array( $cat, $terms, true ) || array_intersect( $terms, get_term_children( $cat, 'product_cat' ) ) ) {
				return true;
			}
		}
	}
	return false;
}

/** Bir ürünü ilgilendiren geçerli kampanyalar (ürün sayfası bilgisi). */
function pm_campaigns_for_product( WC_Product $p ): array {
	return array_values( array_filter( pm_active_campaigns(), static fn( $c ) => 'info' !== $c['type'] && ( $c['products'] || $c['cats'] ) && pm_campaign_eligible( $c, $p ) ) );
}

/* ───────────── Sepet motoru ───────────── */

/** Sepet satırları → kural satırları (KDV dahil birim fiyat; hediye satırları hariç). */
function pm_campaign_lines( WC_Cart $cart, array $c ): array {
	$out = array();
	foreach ( $cart->get_cart() as $ci ) {
		if ( ! empty( $ci['pm_gift'] ) || ! $ci['data'] instanceof WC_Product ) {
			continue;
		}
		$qty   = max( 1, (int) $ci['quantity'] );
		$gross = (float) ( $ci['line_subtotal'] ?? 0 ) + (float) ( $ci['line_subtotal_tax'] ?? 0 );
		$out[] = array(
			'id'       => (int) $ci['product_id'],
			'qty'      => $qty,
			'unit'     => $gross > 0 ? $gross / $qty : (float) wc_get_price_including_tax( $ci['data'] ),
			'eligible' => pm_campaign_eligible( $c, $ci['data'] ),
		);
	}
	return $out;
}

// İndirimler: eksi ücret (KDV dahil indirim tutarı sepetin ortalama KDV oranına göre nete çevrilir).
add_action(
	'woocommerce_cart_calculate_fees',
	static function ( WC_Cart $cart ) {
		$net   = (float) $cart->get_subtotal();
		$tax   = (float) $cart->get_subtotal_tax();
		$ratio = $net > 0 ? 1 + $tax / $net : 1;
		foreach ( pm_active_campaigns() as $c ) {
			if ( 'first_order' === $c['type'] && ! pm_first_order_eligible() ) {
				continue; // Yalnız giriş yapmış ve daha önce siparişi olmayan üye.
			}
			$d = CampaignRules::discount( $c, pm_campaign_lines( $cart, $c ) );
			if ( $d > 0 ) {
				$title = wp_strip_all_tags( $c['title'] );
				$name  = pm_txt( 'camp_fee', array( 'baslik' => $title ) );
				$cart->add_fee( '' !== $name ? $name : $title, -round( $d / $ratio, 4 ), $tax > 0 ); // Ücret satırının adı boş olamaz.
			}
		}
	}
);

// Hediyeler: koşul sağlanınca ekle, bozulunca kaldır; fiyat 0.
add_action(
	'woocommerce_before_calculate_totals',
	static function ( WC_Cart $cart ) {
		static $busy = false;
		if ( $busy || ( is_admin() && ! wp_doing_ajax() ) ) {
			return;
		}
		$busy = true;
		$have = array();
		foreach ( $cart->get_cart() as $key => $ci ) {
			if ( ! empty( $ci['pm_gift'] ) ) {
				$have[ (int) $ci['pm_gift'] ] = $key;
			}
		}
		$due = array();
		foreach ( pm_active_campaigns() as $c ) {
			if ( in_array( $c['type'], array( 'buy_x_get_y', 'gift_over' ), true ) && $c['gift'] && CampaignRules::gift_due( $c, pm_campaign_lines( $cart, $c ) ) ) {
				$g = wc_get_product( $c['gift'] );
				if ( $g && $g->is_purchasable() && $g->is_in_stock() ) {
					$due[ $c['id'] ] = $c;
				}
			}
		}
		foreach ( $have as $cid => $key ) {
			if ( ! isset( $due[ $cid ] ) ) {
				$cart->remove_cart_item( $key );
			}
		}
		foreach ( $due as $cid => $c ) {
			if ( ! isset( $have[ $cid ] ) ) {
				$cart->add_to_cart( $c['gift'], 1, 0, array(), array( 'pm_gift' => $cid ) );
			}
		}
		foreach ( $cart->get_cart() as $ci ) {
			if ( ! empty( $ci['pm_gift'] ) && $ci['data'] instanceof WC_Product ) {
				$ci['data']->set_price( 0 );
			}
		}
		$busy = false;
	},
	30
);
add_filter(
	'woocommerce_cart_item_quantity',
	static fn( $html, $key, $ci ) => ! empty( $ci['pm_gift'] ) ? '<span class="pm-gift-q">' . esc_html( pm_txt( 'camp_gift_qty' ) ) . '</span>' : $html,
	20,
	3
);
add_filter( 'woocommerce_cart_item_remove_link', static fn( $link, $key ) => ! empty( WC()->cart->get_cart_item( $key )['pm_gift'] ) ? '' : $link, 20, 2 );
add_filter( 'woocommerce_store_api_product_quantity_editable', static fn( $e, $p, $ci = null ) => is_array( $ci ) && ! empty( $ci['pm_gift'] ) ? false : $e, 10, 3 );
add_filter(
	'woocommerce_get_item_data',
	static function ( $data, $ci ) {
		if ( ! empty( $ci['pm_gift'] ) ) {
			$data[] = array( 'key' => wp_strip_all_tags( pm_txt( 'camp_gift_label' ) ), 'value' => wp_strip_all_tags( get_the_title( (int) $ci['pm_gift'] ) ) );
		}
		return $data;
	},
	10,
	2
);
add_action(
	'woocommerce_checkout_create_order_line_item',
	static function ( $item, $key, $values ) {
		if ( ! empty( $values['pm_gift'] ) ) {
			$label = pm_txt( 'camp_gift_meta' );
			$item->add_meta_data( '' !== $label ? $label : 'Hediye (kampanya)', wp_strip_all_tags( get_the_title( (int) $values['pm_gift'] ) ), true ); // Meta adı boş olamaz.
		}
	},
	10,
	3
);

/* ───────────── Üyelik kampanyaları (ilk sipariş indirimi, üye ol kupon kazan) ───────────── */

/** Mağazada üyelik açık mı (Hesabım sayfasında kayıt formu)? Kapalıysa üyelik kampanyaları duyurulmaz. */
function pm_signup_open(): bool {
	return pm_registration_enabled() && wc_get_page_id( 'myaccount' ) > 0;
}

/** Geçerli üyelik kampanyaları (first_order / signup_coupon). */
function pm_member_campaigns(): array {
	return array_values( array_filter( pm_active_campaigns(), static fn( $c ) => in_array( $c['type'], CampaignRules::MEMBER_TYPES, true ) ) );
}

/**
 * Giriş yapmış üyenin İLK siparişi mi? Hesabındaki ya da (aynı e-postayla) misafir olarak verilmiş tamamlanmış /
 * hazırlanan / beklemedeki sipariş varsa hayır. İstek içi bellek.
 */
function pm_first_order_eligible(): bool {
	static $mem = null;
	if ( null !== $mem ) {
		return $mem;
	}
	$uid = get_current_user_id();
	if ( ! $uid ) {
		return $mem = false;
	}
	$st   = array( 'wc-processing', 'wc-completed', 'wc-on-hold' );
	$mine = wc_get_orders( array( 'customer_id' => $uid, 'status' => $st, 'limit' => 1, 'return' => 'ids' ) );
	if ( $mine ) {
		return $mem = false;
	}
	$u     = get_userdata( $uid );
	$email = $u ? (string) $u->user_email : '';
	$guest = '' !== $email ? wc_get_orders( array( 'billing_email' => $email, 'status' => $st, 'limit' => 1, 'return' => 'ids' ) ) : array();
	return $mem = ! $guest;
}

/** Kampanya teklif özeti (kutu/e-posta): "%10" ya da "50 ₺". */
function pm_member_offer_value( array $c ): string {
	return $c['percent'] > 0 ? '%' . wc_format_localized_decimal( $c['percent'] ) : wp_strip_all_tags( wc_price( $c['amount'] ) );
}

/**
 * Üye olana kupon: WooCommerce'in hesap açma kancası (Hesabım kaydı ve ödemede hesap açma). Kampanya başına kişiye bir kupon;
 * kupon yalnız o e-postayla, tek kullanımlık. Kod üyeye e-postayla gider ve Hesabım panosunda görünür.
 */
add_action(
	'woocommerce_created_customer',
	static function ( $uid ) {
		$uid = (int) $uid;
		$u   = get_userdata( $uid );
		if ( ! $u || ! is_email( $u->user_email ) ) {
			return;
		}
		foreach ( pm_member_campaigns() as $c ) {
			if ( 'signup_coupon' !== $c['type'] || get_user_meta( $uid, '_pm_signup_coupon_' . $c['id'], true ) ) {
				continue;
			}
			$spec = CampaignRules::signup_coupon( $c, time() );
			if ( ! $spec ) {
				continue;
			}
			$code = '';
			for ( $i = 0; $i < 5 && '' === $code; $i++ ) {
				$try  = CampaignRules::coupon_code( 'HOSGELDIN', random_bytes( 6 ) );
				$code = wc_get_coupon_id_by_code( $try ) ? '' : $try;
			}
			if ( '' === $code ) {
				continue;
			}
			$k = new WC_Coupon();
			$k->set_code( $code );
			$k->set_discount_type( $spec['type'] );
			$k->set_amount( $spec['amount'] );
			$k->set_minimum_amount( $spec['min'] > 0 ? $spec['min'] : '' );
			$k->set_usage_limit( 1 );
			$k->set_usage_limit_per_user( 1 );
			$k->set_email_restrictions( array( $u->user_email ) );
			$k->set_individual_use( false );
			$k->set_description( 'Üyelik kampanyası: ' . wp_strip_all_tags( $c['title'] ) . ' (#' . $c['id'] . ', üye #' . $uid . ')' );
			if ( $spec['expires'] ) {
				$k->set_date_expires( $spec['expires'] );
			}
			$k->save();
			update_user_meta( $uid, '_pm_signup_coupon_' . $c['id'], $code );
			pm_signup_coupon_mail( $u, $c, $code, $spec );
			if ( function_exists( 'wc_add_notice' ) && did_action( 'wp_loaded' ) && WC()->session ) {
				wc_add_notice( pm_txt( 'member_coupon_notice', array( 'kod' => $code ) ), 'success' );
			}
		}
	},
	20
);

function pm_signup_coupon_mail( WP_User $u, array $c, string $code, array $spec ): void {
	$mailer = WC()->mailer();
	$until  = $spec['expires'] ? pm_txt( 'camp_until', array( 'tarih' => wp_date( 'd.m.Y', $spec['expires'] ) ) ) : '';
	$min    = $spec['min'] > 0 ? pm_txt( 'member_coupon_min', array( 'tutar' => wp_strip_all_tags( wc_price( $spec['min'] ) ) ) ) : '';
	$body   = '<p>' . esc_html( pm_txt( 'member_coupon_mail_intro', array( 'deger' => pm_member_offer_value( $c ) ) ) ) . '</p>'
		. '<p style="font-size:22px;font-weight:700;letter-spacing:2px;padding:12px 16px;border:2px dashed #999;display:inline-block">' . esc_html( $code ) . '</p>'
		. '<p>' . esc_html( trim( implode( ' · ', array_filter( array( $min, $until ) ) ) ) ) . '</p>'
		. '<p><a href="' . esc_url( wc_get_page_permalink( 'shop' ) ) . '">' . esc_html( pm_txt( 'member_coupon_mail_cta' ) ) . '</a></p>';
	$mailer->send( $u->user_email, wp_strip_all_tags( $c['title'] ), $mailer->wrap_message( wp_strip_all_tags( $c['title'] ), $body ), array( 'Content-Type: text/html; charset=UTF-8' ) );
}

/** Üyenin kampanya kuponları (Hesabım panosu): kullanılmamış ve süresi geçmemişler. @return array<int,array{code:string,title:string,until:string}> */
function pm_member_coupons( int $uid ): array {
	$out = array();
	foreach ( get_user_meta( $uid ) as $key => $vals ) {
		if ( ! preg_match( '/^_pm_signup_coupon_(\d+)$/', (string) $key, $m ) ) {
			continue;
		}
		$k = new WC_Coupon( (string) $vals[0] );
		if ( ! $k->get_id() || $k->get_usage_count() >= max( 1, (int) $k->get_usage_limit() ) ) {
			continue;
		}
		$exp = $k->get_date_expires();
		if ( $exp && $exp->getTimestamp() < time() ) {
			continue;
		}
		$out[] = array( 'code' => strtoupper( $k->get_code() ), 'title' => get_the_title( (int) $m[1] ), 'until' => $exp ? wp_date( 'd.m.Y', $exp->getTimestamp() ) : '' );
	}
	return $out;
}

/**
 * Ürün sayfası "Üye ol" kutusu: misafire üyelik kampanyasını duyurur (Üye Ol → Hesabım kayıt formu); ilk siparişi
 * olmayan üyeye "sepette uygulanır" bilgisi. Ayar: product.member_box. Değer kampanyadan gelir (uydurma metin yok).
 */
function pm_part_member_box(): void {
	if ( ! \Pivomart\Settings::get( 'product.member_box', true ) || ! pm_signup_open() ) {
		return;
	}
	$logged = is_user_logged_in();
	foreach ( pm_member_campaigns() as $c ) {
		if ( $logged && ( 'signup_coupon' === $c['type'] || ! pm_first_order_eligible() ) ) {
			continue;
		}
		$text = $logged ? pm_txt( 'member_box_first_ok', array( 'deger' => pm_member_offer_value( $c ) ) ) : wp_strip_all_tags( $c['title'] );
		echo '<div class="pm-memberbox">' . pm_icon( 'gift' ) . '<p>' . esc_html( $text ) // phpcs:ignore WordPress.Security.EscapeOutput
			. ( $c['min'] > 0 ? '<small>' . esc_html( pm_txt( 'member_coupon_min', array( 'tutar' => wp_strip_all_tags( wc_price( $c['min'] ) ) ) ) ) . '</small>' : '' ) . '</p>';
		if ( ! $logged ) {
			echo '<a class="pm-btn pm-btn--primary pm-memberbox__cta" href="' . esc_url( add_query_arg( 'kayit', '1', wc_get_page_permalink( 'myaccount' ) ) ) . '">' . pm_icon( 'user' ) . '<span>' . esc_html( pm_txt( 'member_box_cta' ) ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</div>';
		return; // Tek kutu (ilk sıradaki kampanya).
	}
}
add_action( 'woocommerce_single_product_summary', 'pm_part_member_box', 12 );

// Sepet/ödeme: misafire ilk sipariş indirimini hatırlat (giriş yapınca uygulanır).
foreach ( array( 'woocommerce_before_cart', 'woocommerce_before_checkout_form' ) as $pm_hook ) {
	add_action(
		$pm_hook,
		static function () {
			if ( is_user_logged_in() || ! pm_signup_open() ) {
				return;
			}
			foreach ( pm_member_campaigns() as $c ) {
				if ( 'first_order' === $c['type'] ) {
					wc_print_notice( esc_html( pm_txt( 'member_cart_hint', array( 'deger' => pm_member_offer_value( $c ) ) ) ) . ' <a href="' . esc_url( add_query_arg( 'kayit', '1', wc_get_page_permalink( 'myaccount' ) ) ) . '">' . esc_html( pm_txt( 'member_box_cta' ) ) . '</a>', 'notice' );
					return;
				}
			}
		},
		5
	);
}

/* ───────────── Ürün sayfası: kampanya bilgisi ───────────── */

/** Ürüne uyan kampanyaların notu (özet öncelik 13; sırası Ürün özeti sırasıyla değişebilir — adı SummaryOrder'da). */
function pm_part_campaign_note(): void {
	global $product;
	if ( ! $product instanceof WC_Product ) {
		return;
	}
	foreach ( pm_campaigns_for_product( $product ) as $c ) {
		$label = 'product_discount' === $c['type'] ? pm_txt( 'camp_note_percent', array( 'oran' => wc_format_localized_decimal( $c['percent'] ) ) ) : $c['title'];
		$until = $c['end'] ? pm_txt( 'camp_until', array( 'tarih' => wp_date( 'd.m.Y', $c['end'] ) ) ) : '';
		$until = '' !== $until ? ' · ' . $until : '';
		echo '<a class="pm-camp-note" href="' . esc_url( get_permalink( $c['id'] ) ) . '">' . pm_icon( 'discount' ) . '<span><b>' . esc_html( $label ) . '</b>' . esc_html( $until ) . '</span>' . pm_icon( 'chevron-right' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}
add_action( 'woocommerce_single_product_summary', 'pm_part_campaign_note', 13 );

/* ───────────── Sayfalar: /kampanyalar/ ve /kampanya/<ad>/ ───────────── */

add_filter(
	'template_include',
	static function ( $t ) {
		if ( is_post_type_archive( PM_CAMPAIGN ) ) {
			return PM_DIR . '/templates/campaigns.php';
		}
		if ( is_singular( PM_CAMPAIGN ) ) {
			return PM_DIR . '/templates/campaign.php';
		}
		return $t;
	}
);
add_filter( 'pm_request_components', static fn( $ids ) => is_post_type_archive( PM_CAMPAIGN ) || is_singular( PM_CAMPAIGN ) ? array_merge( $ids, array( 'campaigns', 'product-card' ), is_post_type_archive( PM_CAMPAIGN ) ? array( 'newsletter' ) : array() ) : $ids );

/*
 * Kampanyalar sayfası SEO başlığı / meta açıklaması (Pivomart → Kampanyalar sayfası). Boş alan dokunulmaz.
 * SEOPress / Yoast / Rank Math varsa onların süzgeçleriyle (tek etiket basılır), yoksa tema kendisi basar.
 */
function pm_camp_seo( string $k ): string {
	return is_post_type_archive( PM_CAMPAIGN ) ? trim( wp_strip_all_tags( (string) \Pivomart\Settings::get( 'camp_page.' . $k, '' ) ) ) : '';
}
add_filter( 'pre_get_document_title', static fn( $t ) => '' !== pm_camp_seo( 'seo_title' ) ? pm_camp_seo( 'seo_title' ) : $t, 99 );
foreach ( array( 'seopress_titles_title', 'wpseo_title', 'rank_math/frontend/title' ) as $pm_hook ) {
	add_filter( $pm_hook, static fn( $t ) => '' !== pm_camp_seo( 'seo_title' ) ? pm_camp_seo( 'seo_title' ) : $t, 99 );
}
foreach ( array( 'seopress_titles_desc', 'wpseo_metadesc', 'rank_math/frontend/description' ) as $pm_hook ) {
	add_filter( $pm_hook, static fn( $d ) => '' !== pm_camp_seo( 'seo_desc' ) ? pm_camp_seo( 'seo_desc' ) : $d, 99 );
}
add_action(
	'wp_head',
	static function () {
		if ( '' === pm_camp_seo( 'seo_desc' ) || defined( 'SEOPRESS_VERSION' ) || defined( 'WPSEO_VERSION' ) || class_exists( 'RankMath' ) ) {
			return;
		}
		echo '<meta name="description" content="' . esc_attr( pm_camp_seo( 'seo_desc' ) ) . '">' . "\n";
	},
	1
);

/**
 * Kampanya kartları: yayındaki geçerli + yaklaşan kampanyalar ve (ürünü varsa) "Çok Al Az Öde" /
 * "Ücretsiz Kargo" liste kartları.
 */
function pm_campaign_cards(): array {
	$out = array();
	$ids = get_posts( array( 'post_type' => PM_CAMPAIGN, 'post_status' => 'publish', 'posts_per_page' => 30, 'fields' => 'ids', 'orderby' => 'menu_order date', 'order' => 'ASC', 'no_found_rows' => true ) );
	$now = time();
	foreach ( $ids as $id ) {
		$c = pm_campaign( (int) $id );
		if ( $c['end'] && $c['end'] < $now ) {
			continue; // Bitmiş kampanya listelenmez.
		}
		$out[] = array(
			'title' => $c['title'],
			'text'  => get_the_excerpt( $id ),
			'url'   => get_permalink( $id ),
			'img'   => (int) get_post_thumbnail_id( $id ),
			'until' => $c['end'] ? wp_date( 'd.m.Y', $c['end'] ) : '',
			'soon'  => $c['start'] > $now ? wp_date( 'd.m.Y', $c['start'] ) : '',
			'tone'  => 'brand',
		);
	}
	foreach ( pm_lists() as $l ) {
		if ( in_array( $l['type'], array( 'bundle', 'freeship' ), true ) && pm_campaign_ids( $l['type'] ) ) {
			$out[] = array( 'title' => $l['title'], 'text' => (string) \Pivomart\Facts::text( $l['text'] ), 'url' => home_url( $l['slug'] . '/' ), 'img' => 0, 'until' => '', 'soon' => '', 'tone' => 'bundle' === $l['type'] ? 'amber' : 'sky', 'icon' => 'bundle' === $l['type'] ? 'package' : 'truck' );
		}
	}
	return $out;
}

/** Kampanya detayındaki ürünler (uygun ürünler + hediye). */
function pm_campaign_product_ids( array $c ): array {
	$ids = $c['products'];
	if ( $c['cats'] ) {
		$ids = array_merge( $ids, wc_get_products( array( 'status' => 'publish', 'limit' => 24, 'return' => 'ids', 'stock_status' => 'instock', 'tax_query' => array( array( 'taxonomy' => 'product_cat', 'terms' => $c['cats'] ) ), 'orderby' => 'popularity' ) ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	}
	return array_slice( array_values( array_unique( array_map( 'intval', $ids ) ) ), 0, 24 );
}

/* ───────────── Yönetim: kural kutusu ───────────── */

add_action(
	'add_meta_boxes',
	static function () {
		add_meta_box( 'pm-campaign-rule', 'Kampanya kuralı ve geçerlilik', 'pm_campaign_metabox', PM_CAMPAIGN, 'normal', 'high' );
	}
);
add_action(
	'admin_enqueue_scripts',
	static function () {
		$s = get_current_screen();
		if ( $s && PM_CAMPAIGN === $s->post_type ) {
			wp_enqueue_script( 'wc-enhanced-select' );
			wp_enqueue_style( 'woocommerce_admin_styles' );
		}
	}
);

function pm_campaign_metabox( WP_Post $post ): void {
	$c     = pm_campaign( $post->ID );
	$types = array(
		'info'             => 'Yalnız duyuru (kural yok; banner + şartlar)',
		'n_for_m'          => 'N al M öde (ör. 3 al 2 öde — en ucuz bedava)',
		'buy_x_get_y'      => 'X alana Y bedava (hediye ürün)',
		'gift_over'        => 'X TL üzeri alışverişe hediye ürün',
		'amount_off_over'  => 'X TL üzeri alışverişte Z TL indirim',
		'percent_off_cart' => 'Sepette % indirim (ör. hafta sonu %5)',
		'product_discount' => 'Seçili ürünlere sepette % indirim (ör. Z gün geçerli)',
		'first_order'      => 'Üye ol, ilk siparişine özel indirim (% ya da ₺, sepette kendiliğinden)',
		'signup_coupon'    => 'Üye ol, hediye kupon kazan (kişiye özel tek kullanımlık kupon + e-posta)',
	);
	$dt    = static fn( $ts ) => $ts ? wp_date( 'Y-m-d\TH:i', $ts ) : '';
	$sel   = static function ( string $name, array $ids, string $action, string $ph ) {
		echo '<select class="wc-product-search" multiple style="width:100%" name="' . esc_attr( $name ) . '[]" data-placeholder="' . esc_attr( $ph ) . '" data-action="' . esc_attr( $action ) . '">';
		foreach ( $ids as $id ) {
			$p = wc_get_product( $id );
			if ( $p ) {
				echo '<option value="' . (int) $id . '" selected>' . esc_html( wp_strip_all_tags( $p->get_formatted_name() ) ) . '</option>';
			}
		}
		echo '</select>';
	};
	wp_nonce_field( 'pm_campaign_save', 'pm_campaign_nonce' );
	?>
	<style>.pmc-g{display:grid;grid-template-columns:220px 1fr;gap:10px 16px;align-items:center}.pmc-g label{font-weight:600}.pmc-g .d{grid-column:2;color:#646970;margin-top:-6px}</style>
	<div class="pmc-g">
		<label for="pmc_type">Kampanya türü</label>
		<select id="pmc_type" name="pmc[type]"><?php foreach ( $types as $k => $v ) : ?><option value="<?php echo esc_attr( $k ); ?>"<?php selected( $c['type'], $k ); ?>><?php echo esc_html( $v ); ?></option><?php endforeach; ?></select>
		<label>Başlangıç / bitiş</label>
		<span><input type="datetime-local" name="pmc[start]" value="<?php echo esc_attr( $dt( $c['start'] ) ); ?>"> — <input type="datetime-local" name="pmc[end]" value="<?php echo esc_attr( $dt( $c['end'] ) ); ?>"></span>
		<span class="d">Boş = süresiz. Bitince kampanya kendiliğinden durur ve listeden kalkar.</span>
		<label>Geçerli günler</label>
		<span><?php foreach ( array( 1 => 'Pzt', 2 => 'Sal', 3 => 'Çar', 4 => 'Per', 5 => 'Cum', 6 => 'Cmt', 7 => 'Paz' ) as $k => $v ) : ?><label style="font-weight:400;margin-right:10px"><input type="checkbox" name="pmc[days][]" value="<?php echo (int) $k; ?>"<?php checked( in_array( $k, $c['days'], true ) ); ?>> <?php echo esc_html( $v ); ?></label><?php endforeach; ?></span>
		<span class="d">Hiçbiri seçilmezse her gün. Hafta sonu kampanyası için Cmt + Paz.</span>
		<label>Uygun ürünler</label>
		<?php $sel( 'pmc[products]', $c['products'], 'woocommerce_json_search_products', 'Ürün ara…' ); ?>
		<label for="pmc_cats">Uygun kategoriler</label>
		<select id="pmc_cats" class="wc-enhanced-select" multiple style="width:100%" name="pmc[cats][]" data-placeholder="Kategori seç…">
			<?php foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) ) as $t ) : ?>
				<option value="<?php echo (int) $t->term_id; ?>"<?php selected( in_array( (int) $t->term_id, $c['cats'], true ) ); ?>><?php echo esc_html( $t->name ); ?></option>
			<?php endforeach; ?>
		</select>
		<span class="d">Ürün ve kategori boşsa kampanya tüm ürünlerde geçerlidir.</span>
		<label>N / M (N al M öde)</label>
		<span><input type="number" min="2" name="pmc[n]" value="<?php echo (int) $c['n']; ?>" style="width:80px"> al <input type="number" min="1" name="pmc[m]" value="<?php echo (int) $c['m']; ?>" style="width:80px"> öde</span>
		<label>X adet (X alana Y bedava)</label>
		<input type="number" min="1" name="pmc[qty_x]" value="<?php echo (int) $c['qty_x']; ?>" style="width:100px">
		<label>Hediye ürün</label>
		<?php $sel( 'pmc[gift]', $c['gift'] ? array( $c['gift'] ) : array(), 'woocommerce_json_search_products', 'Hediye ürün ara… (tek ürün)' ); ?>
		<label>En az sepet tutarı (₺, KDV dahil)</label>
		<input type="number" min="0" step="0.01" name="pmc[min]" value="<?php echo esc_attr( (string) $c['min'] ); ?>" style="width:140px">
		<label>İndirim tutarı (₺)</label>
		<input type="number" min="0" step="0.01" name="pmc[amount]" value="<?php echo esc_attr( (string) $c['amount'] ); ?>" style="width:140px">
		<label>İndirim oranı (%)</label>
		<input type="number" min="0" max="100" step="0.1" name="pmc[percent]" value="<?php echo esc_attr( (string) $c['percent'] ); ?>" style="width:100px">
		<label>Kupon geçerlilik süresi (gün)</label>
		<input type="number" min="0" max="3650" name="pmc[valid_days]" value="<?php echo (int) $c['valid_days']; ?>" style="width:100px">
		<span class="d">Yalnız "Üye ol, hediye kupon kazan": kupon üyelikten itibaren bu kadar gün geçerli (0 = süresiz). Oran girilirse yüzde, girilmezse tutar kadar indirim.</span>
	</div>
	<?php if ( in_array( $c['type'], CampaignRules::MEMBER_TYPES, true ) && ! pm_signup_open() ) : ?>
		<p class="notice notice-warning inline" style="padding:8px 12px">Üyelik kampanyası için WooCommerce → Ayarlar → Hesaplar ve Gizlilik'te <b>"Hesabım sayfasında müşterilerin hesap oluşturmasına izin ver"</b> açık olmalı; kapalıyken kampanya sitede duyurulmaz.</p>
	<?php endif; ?>
	<p class="description">Üyelik kampanyalarında başlık ürün sayfasındaki "Üye Ol" kutusunda görünür (ör. "Üye Ol, İlk Siparişine Özel %10 İndirim"). İlk sipariş indirimi yalnız giriş yapmış ve daha önce siparişi olmayan üyeye uygulanır.</p>
	<p class="description">Banner = "Öne çıkan görsel" (önerilen 1200×600). Kısa açıklama = "Özet". Kullanım şartları = yazının içeriği. Sepette indirimler "Kampanya: …" satırı olarak, hediyeler 0 ₺ ürün olarak görünür.</p>
	<?php
}

add_action(
	'save_post_' . PM_CAMPAIGN,
	static function ( $post_id ) {
		if ( ! isset( $_POST['pm_campaign_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pm_campaign_nonce'] ) ), 'pm_campaign_save' ) || ! current_user_can( 'edit_post', $post_id ) || ! current_user_can( 'manage_woocommerce' ) || wp_is_post_revision( $post_id ) ) {
			return;
		}
		$in   = isset( $_POST['pmc'] ) && is_array( $_POST['pmc'] ) ? wp_unslash( $_POST['pmc'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- alan alan aşağıda temizlenir.
		$ts   = static function ( $v ) {
			$v = sanitize_text_field( (string) $v );
			if ( '' === $v ) {
				return 0;
			}
			$d = date_create_immutable( $v, wp_timezone() );
			return $d ? $d->getTimestamp() : 0;
		};
		$ints = static fn( $v ) => array_values( array_unique( array_filter( array_map( 'absint', (array) $v ) ) ) );
		$type = in_array( $in['type'] ?? '', CampaignRules::TYPES, true ) ? $in['type'] : 'info';
		$gift = $ints( $in['gift'] ?? array() );
		$vals = array(
			'type'     => $type,
			'start'    => $ts( $in['start'] ?? '' ),
			'end'      => $ts( $in['end'] ?? '' ),
			'days'     => array_values( array_intersect( $ints( $in['days'] ?? array() ), range( 1, 7 ) ) ),
			'products' => $ints( $in['products'] ?? array() ),
			'cats'     => $ints( $in['cats'] ?? array() ),
			'n'        => max( 2, absint( $in['n'] ?? 3 ) ),
			'm'        => max( 1, absint( $in['m'] ?? 2 ) ),
			'qty_x'    => max( 1, absint( $in['qty_x'] ?? 1 ) ),
			'gift'     => $gift ? $gift[0] : 0,
			'min'      => max( 0, (float) wc_format_decimal( $in['min'] ?? 0 ) ),
			'amount'   => max( 0, (float) wc_format_decimal( $in['amount'] ?? 0 ) ),
			'percent'  => max( 0, min( 100, (float) wc_format_decimal( $in['percent'] ?? 0 ) ) ),
			'valid_days' => max( 0, min( 3650, absint( $in['valid_days'] ?? 30 ) ) ),
		);
		foreach ( $vals as $k => $v ) {
			update_post_meta( $post_id, '_pmc_' . $k, $v );
		}
		Cache::bump( 'settings' );
	}
);
