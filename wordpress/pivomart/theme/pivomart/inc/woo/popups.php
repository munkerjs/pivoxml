<?php
/**
 * Popup'lar (Pivomart → Popup'lar). Tasarım: docs/superpowers/specs/2026-10-30-popup-design.md
 *
 *  - Türler: kampanya, bülten (+ isteğe bağlı kişiye özel hoş geldin kuponu), duyuru.
 *  - Sayfa başına en fazla bir popup; sayfaya yalnız kurallar (≤1 KB JSON) basılır, içerik/CSS tetiklenince gelir.
 *  - Sepet, ödeme, sipariş tamamlandı ve Hesabım sayfalarında açılmaz.
 *  - Ayar biçimi ve eşleşme kuralları: inc/core/PopupRules.php (birim testli).
 *
 * @package Pivomart
 */

use Pivomart\PopupRules;

defined( 'ABSPATH' ) || exit;

const PM_POPUP = 'pm_popup';

add_action(
	'init',
	static function () {
		register_post_type(
			PM_POPUP,
			array(
				'labels'       => array(
					'name'          => "Popup'lar",
					'singular_name' => 'Popup',
					'add_new'       => 'Yeni popup',
					'add_new_item'  => 'Yeni popup',
					'edit_item'     => "Popup'ı düzenle",
					'all_items'     => "Popup'lar",
				),
				'public'       => false,
				'show_ui'      => true,
				'show_in_menu' => 'pivomart',
				'supports'     => array( 'title', 'thumbnail' ),
				'menu_icon'    => 'dashicons-format-chat',
				'capabilities' => pm_cpt_caps( 'manage_woocommerce' ),
				'map_meta_cap' => true,
			)
		);
	}
);

/** Bir popup'ın ayarı (yayın durumundan bağımsız). */
function pm_popup( int $id ): array {
	$raw       = json_decode( (string) get_post_meta( $id, '_pmp', true ), true );
	$raw       = is_array( $raw ) ? $raw : array();
	$raw['id'] = $id;
	$raw['image'] = (int) get_post_thumbnail_id( $id );
	if ( ! empty( $raw['campaign'] ) && function_exists( 'pm_campaign' ) && PM_CAMPAIGN === get_post_type( (int) $raw['campaign'] ) ) {
		$raw['camp_end'] = (int) pm_campaign( (int) $raw['campaign'] )['end'];
	}
	return PopupRules::normalize( $raw );
}

/** Yayındaki tüm popup'lar (önbellekli; kayıt/silmede temizlenir). */
function pm_popups_all(): array {
	$all = get_transient( 'pm_popups' );
	if ( ! is_array( $all ) ) {
		$all = array_map( 'pm_popup', get_posts( array( 'post_type' => PM_POPUP, 'post_status' => 'publish', 'numberposts' => 50, 'fields' => 'ids' ) ) );
		set_transient( 'pm_popups', $all, DAY_IN_SECONDS );
	}
	return $all;
}

$pm_popups_flush = static function ( $post_id = 0 ) {
	if ( ! $post_id || in_array( get_post_type( $post_id ), array( PM_POPUP, PM_CAMPAIGN ), true ) ) {
		delete_transient( 'pm_popups' );
		do_action( 'litespeed_purge_all' );
	}
};
add_action( 'save_post', $pm_popups_flush );
add_action( 'deleted_post', $pm_popups_flush );
add_action( 'trashed_post', $pm_popups_flush );

/** Popup açılmayan sayfalar. */
function pm_popup_excluded(): bool {
	return is_admin() || pm_is_partial() || is_cart() || is_checkout() || is_account_page() || is_customize_preview();
}

/** Sayfa bağlamı (PopupRules::matches için). */
function pm_popup_ctx(): array {
	$cats = array();
	$add  = static function ( int $tid ) use ( &$cats ) {
		$cats[] = $tid;
		foreach ( get_ancestors( $tid, 'product_cat' ) as $a ) {
			$cats[] = (int) $a;
		}
	};
	if ( is_product_category() ) {
		$add( (int) get_queried_object_id() );
	}
	if ( is_product() ) {
		foreach ( wc_get_product_term_ids( get_queried_object_id(), 'product_cat' ) as $t ) {
			$add( (int) $t );
		}
	}
	return array(
		'home'     => is_front_page(),
		'cats'     => array_values( array_unique( $cats ) ),
		'product'  => is_product() ? (int) get_queried_object_id() : 0,
		'page'     => is_page() ? (int) get_queried_object_id() : 0,
		'campaign' => is_post_type_archive( PM_CAMPAIGN ) || is_singular( PM_CAMPAIGN ),
	);
}

/** Bu sayfanın adayları (istek başına bir kez). */
function pm_popup_candidates(): array {
	static $mem = null;
	if ( null === $mem ) {
		$mem = pm_popup_excluded() ? array() : array_slice( PopupRules::candidates( pm_popups_all(), pm_popup_ctx(), time() ), 0, 3 );
	}
	return $mem;
}

add_filter( 'pm_request_components', static fn( array $ids ) => pm_popup_candidates() ? array_merge( $ids, array( 'popup' ) ) : $ids );

add_action(
	'wp_footer',
	static function () {
		$c = pm_popup_candidates();
		if ( ! $c ) {
			return;
		}
		$data = array(
			'list' => array_map( array( PopupRules::class, 'client' ), $c ),
			'rest' => esc_url_raw( rest_url( 'pivomart/v1/popup/' ) ),
			'nl'   => esc_url_raw( rest_url( 'pivomart/v1/newsletter' ) ),
			'css'  => PM_URI . '/assets/dist/c/popup.css?v=' . PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/dist/c/popup.css' ),
		);
		echo '<script type="application/json" id="pm-popups">' . wp_json_encode( $data, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput
	},
	5
);

/* ───────────── İçerik HTML'i ───────────── */

function pm_popup_html( array $p ): string {
	$uid  = 'pm-pop-' . $p['id'];
	$url  = $p['url'];
	$btn  = $p['button'];
	if ( $p['campaign'] && 'publish' === get_post_status( $p['campaign'] ) ) {
		$url = $url ?: (string) get_permalink( $p['campaign'] );
		$btn = $btn ?: pm_txt( 'pop_camp_btn' );
	}
	ob_start();
	?>
	<div class="pm-pop__card pm-pop--<?php echo esc_attr( $p['type'] ); ?><?php echo $p['image'] ? ' has-img' : ''; ?>" role="dialog" aria-modal="true" aria-labelledby="<?php echo esc_attr( $uid ); ?>-t" data-id="<?php echo (int) $p['id']; ?>">
		<button type="button" class="pm-pop__x" data-pm-pop-close aria-label="<?php echo esc_attr( pm_txt( 'pop_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></button>
		<?php if ( $p['image'] && 'info' !== $p['type'] ) : ?>
			<div class="pm-pop__img"><?php echo wp_get_attachment_image( $p['image'], 'large', false, array( 'loading' => 'eager', 'alt' => '' ) ); ?></div>
		<?php endif; ?>
		<div class="pm-pop__body">
			<strong class="pm-pop__t" id="<?php echo esc_attr( $uid ); ?>-t"><?php echo esc_html( $p['title'] ); ?></strong>
			<?php if ( '' !== $p['text'] ) : ?><p class="pm-pop__d"><?php echo nl2br( esc_html( (string) \Pivomart\Facts::text( $p['text'] ) ?: $p['text'] ) ); ?></p><?php endif; ?>
			<?php if ( 'newsletter' === $p['type'] ) : ?>
				<?php $kl = pm_txt( 'nl_kvkk_link' ); $kvkk = '' !== $kl && function_exists( 'pm_account_page_link' ) ? pm_account_page_link( 'kvkk_page', $kl ) : ''; ?>
				<form class="pm-pop__f" data-pm-popnl novalidate>
					<div class="pm-pop__row">
						<label class="pm-sr" for="<?php echo esc_attr( $uid ); ?>-e"><?php echo esc_html( pm_txt( 'pop_email_label' ) ); ?></label>
						<input id="<?php echo esc_attr( $uid ); ?>-e" type="email" name="email" required placeholder="<?php echo esc_attr( pm_txt( 'pop_email_ph' ) ); ?>" autocomplete="email" inputmode="email">
						<button type="submit" class="pm-btn pm-btn--primary"><?php echo esc_html( $btn ?: pm_txt( 'pop_subscribe' ) ); ?></button>
					</div>
					<label class="pm-pop__hp" aria-hidden="true">Web sitesi<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
					<label class="pm-pop__consent"><input type="checkbox" name="consent" value="1" required> <span><?php echo esc_html( function_exists( 'pm_nl_consent' ) ? pm_nl_consent() : PM_NL_CONSENT ); ?><?php echo $kvkk ? ' ' . wp_kses_post( $kvkk ) : ''; ?></span></label>
					<p class="pm-pop__msg" role="status" aria-live="polite"></p>
				</form>
			<?php elseif ( $url ) : ?>
				<a class="pm-btn pm-btn--primary pm-pop__cta" href="<?php echo esc_url( $url ); ?>" data-pm-pop-click><?php echo esc_html( $btn ?: pm_txt( 'pop_cta' ) ); ?></a>
			<?php endif; ?>
		</div>
	</div>
	<?php
	return (string) ob_get_clean();
}

/* ───────────── REST: içerik, sayaç ───────────── */

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'pivomart/v1',
			'/popup/(?P<id>\d+)',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true', // Yalnız yayında ve süresi geçerli popup döner.
				'callback'            => static function ( WP_REST_Request $r ) {
					$id = (int) $r['id'];
					if ( PM_POPUP !== get_post_type( $id ) || 'publish' !== get_post_status( $id ) ) {
						return new WP_Error( 'pm_popup', 'Bulunamadı.', array( 'status' => 404 ) );
					}
					$p = pm_popup( $id );
					if ( ! PopupRules::active( $p, time() ) ) {
						return new WP_Error( 'pm_popup', 'Bulunamadı.', array( 'status' => 404 ) );
					}
					return rest_ensure_response( array( 'html' => pm_popup_html( $p ) ) );
				},
			)
		);
		register_rest_route(
			'pivomart/v1',
			'/popup/(?P<id>\d+)/hit',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true', // Aynı kaynak denetimi; yalnız sayaç artar.
				'callback'            => static function ( WP_REST_Request $r ) {
					$k = (string) $r->get_param( 'k' );
					if ( pm_same_origin() && in_array( $k, array( 'view', 'click' ), true ) && PM_POPUP === get_post_type( (int) $r['id'] ) && pm_count_once( 'pop' . $k . (int) $r['id'] ) ) {
						pm_popup_count( (int) $r['id'], $k . 's' ); // views, clicks
					}
					return rest_ensure_response( array( 'ok' => true ) );
				},
			)
		);
	}
);

/** Sayaç (atomik artış): $kind = views | clicks | signups. */
function pm_popup_count( int $id, string $kind ): void {
	global $wpdb;
	$key = '_pmp_' . $kind;
	$n   = $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->postmeta} SET meta_value = meta_value + 1 WHERE post_id = %d AND meta_key = %s", $id, $key ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	if ( ! $n ) {
		add_post_meta( $id, $key, 1, true ) || $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->postmeta} SET meta_value = meta_value + 1 WHERE post_id = %d AND meta_key = %s", $id, $key ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	}
	wp_cache_delete( $id, 'post_meta' );
}

/* ───────────── Hoş geldin kuponu (bülten popup'ı) ───────────── */

/** Bu e-postayla hesap ya da sipariş var mı (hoş geldin kodu yeni müşteriye). */
function pm_popup_known_customer( string $email ): bool {
	return (bool) email_exists( $email ) || (bool) wc_get_orders( array( 'billing_email' => $email, 'limit' => 1, 'return' => 'ids' ) );
}

/** Kişiye özel, tek kullanımlık kupon üretir; kodu döner. */
function pm_popup_coupon( array $p, string $email ): string {
	$c = $p['coupon'];
	do {
		$code = 'HG-' . strtoupper( wp_generate_password( 6, false, false ) );
	} while ( wc_get_coupon_id_by_code( $code ) );
	$cp = new WC_Coupon();
	$cp->set_code( $code );
	$cp->set_discount_type( $c['kind'] );
	$cp->set_amount( $c['amount'] );
	$cp->set_individual_use( true );
	$cp->set_usage_limit( 1 );
	$cp->set_usage_limit_per_user( 1 );
	// E-posta kısıtı WooCommerce'in kendi alanında değil (misafir sepette e-posta bilinmediği için kodu uygulayamazdı);
	// kontrol aşağıda: e-posta bilindiği anda ve ödemede.
	$cp->update_meta_data( '_pm_coupon_email', $email );
	$cp->set_date_expires( time() + $c['days'] * DAY_IN_SECONDS );
	if ( $c['min'] > 0 ) {
		$cp->set_minimum_amount( $c['min'] );
	}
	$cp->set_description( sprintf( "Hoş geldin kuponu — popup #%d (%s)", $p['id'], get_the_title( $p['id'] ) ) );
	$cp->save();
	return $code;
}

/** Kişiye özel kodun e-postası (yoksa ''). */
function pm_coupon_owner( WC_Coupon $c ): string {
	return strtolower( (string) $c->get_meta( '_pm_coupon_email' ) );
}

// Sepette: e-posta biliniyorsa (üye ya da ödeme formunda yazılmış) eşleşmeli; bilinmiyorsa ödemeye bırakılır.
add_filter(
	'woocommerce_coupon_is_valid',
	static function ( $valid, $coupon, $discounts ) {
		$owner = $coupon instanceof WC_Coupon ? pm_coupon_owner( $coupon ) : '';
		if ( ! $valid || '' === $owner ) {
			return $valid;
		}
		$obj   = is_object( $discounts ) && method_exists( $discounts, 'get_object' ) ? $discounts->get_object() : null;
		$known = array( strtolower( (string) wp_get_current_user()->user_email ) );
		if ( $obj instanceof WC_Cart ) {
			$known[] = strtolower( (string) $obj->get_customer()->get_billing_email() );
		} elseif ( $obj instanceof WC_Order ) {
			$known[] = strtolower( (string) $obj->get_billing_email() );
		}
		$known = array_filter( $known );
		if ( $known && ! in_array( $owner, $known, true ) ) {
			throw new Exception( esc_html( pm_txt( 'coupon_not_yours' ) ), 100 );
		}
		return $valid;
	},
	10,
	3
);

// Kişiye özel kod reddedilir/kaldırılırsa WooCommerce'in genel "geçersiz" mesajı yerine açıklayıcı mesaj.
add_filter(
	'woocommerce_coupon_error',
	static function ( $msg, $code, $coupon ) {
		$own = $coupon instanceof WC_Coupon && '' !== pm_coupon_owner( $coupon );
		return $own && in_array( (int) $code, array( WC_Coupon::E_WC_COUPON_INVALID_FILTERED, WC_Coupon::E_WC_COUPON_INVALID_REMOVED ), true ) ? esc_html( pm_txt( 'coupon_not_yours' ) ) : $msg;
	},
	10,
	3
);

// Ödemede kesin kontrol: fatura e-postası kodun sahibi olmalı.
add_action(
	'woocommerce_after_checkout_validation',
	static function ( $data, $errors ) {
		$mail = strtolower( sanitize_email( (string) ( $data['billing_email'] ?? '' ) ) );
		foreach ( WC()->cart ? WC()->cart->get_applied_coupons() : array() as $code ) {
			$owner = pm_coupon_owner( new WC_Coupon( $code ) );
			if ( '' !== $owner && $owner !== $mail ) {
				WC()->cart->remove_coupon( $code );
				$errors->add( 'pm_coupon', esc_html( pm_txt( 'coupon_not_yours' ) ) );
			}
		}
	},
	10,
	2
);

// Misafir sepette kişiye özel kodu uyguladığında: ödemede aynı e-postayı kullanması gerektiği hatırlatılır.
add_action(
	'woocommerce_applied_coupon',
	static function ( $code ) {
		$c = new WC_Coupon( $code );
		if ( '' !== pm_coupon_owner( $c ) && ! is_user_logged_in() ) {
			wc_add_notice( esc_html( pm_txt( 'coupon_use_same_email' ) ), 'notice' );
		}
	}
);

/* ───────────── Yönetim ───────────── */

add_action(
	'add_meta_boxes',
	static function () {
		add_meta_box( 'pm-popup', 'Popup ayarları', 'pm_popup_metabox', PM_POPUP, 'normal', 'high' );
	}
);
add_action(
	'admin_enqueue_scripts',
	static function () {
		$s = get_current_screen();
		if ( $s && PM_POPUP === $s->post_type ) {
			wp_enqueue_script( 'wc-enhanced-select' );
			wp_enqueue_style( 'woocommerce_admin_styles' );
		}
	}
);

function pm_popup_metabox( WP_Post $post ): void {
	$p     = pm_popup( $post->ID );
	$dt    = static fn( $ts ) => $ts ? wp_date( 'Y-m-d\TH:i', $ts ) : '';
	$opt   = static function ( string $name, array $opts, string $cur, string $id = '' ) {
		echo '<select name="' . esc_attr( $name ) . '"' . ( $id ? ' id="' . esc_attr( $id ) . '"' : '' ) . '>';
		foreach ( $opts as $k => $v ) {
			echo '<option value="' . esc_attr( $k ) . '"' . selected( $cur, $k, false ) . '>' . esc_html( $v ) . '</option>';
		}
		echo '</select>';
	};
	$camps = get_posts( array( 'post_type' => PM_CAMPAIGN, 'post_status' => 'publish', 'numberposts' => 50 ) );
	wp_nonce_field( 'pm_popup_save', 'pm_popup_nonce' );
	?>
	<style>.pmp-g{display:grid;grid-template-columns:220px 1fr;gap:10px 16px;align-items:center}.pmp-g>label{font-weight:600}.pmp-g .d{grid-column:2;color:#646970;margin-top:-6px}.pmp-g h3{grid-column:1/-1;margin:14px 0 0;padding-top:12px;border-top:1px solid #e0e0e0}.pmp-t{display:none}</style>
	<div class="pmp-g">
		<h3 style="border:0;padding:0;margin:0">İçerik</h3>
		<label for="pmp_type">Tür</label>
		<?php $opt( 'pmp[type]', array( 'campaign' => 'Kampanya duyurusu (görsel + düğme)', 'newsletter' => 'Bülten / indirim kodu (e-posta toplar)', 'info' => 'Bilgi / duyuru (metin)' ), $p['type'], 'pmp_type' ); ?>
		<label for="pmp_title">Başlık</label>
		<input type="text" id="pmp_title" name="pmp[title]" value="<?php echo esc_attr( $p['title'] ); ?>" class="large-text" maxlength="90" required>
		<label for="pmp_text">Metin</label>
		<textarea id="pmp_text" name="pmp[text]" rows="3" class="large-text" maxlength="400"><?php echo esc_textarea( $p['text'] ); ?></textarea>
		<span class="d">{ucretsiz_kargo_esigi}, {iade_suresi} gibi yer tutucular mağaza bilgilerinden dolar. Görsel: sağdaki "Öne çıkan görsel" (yatay, 2:1 önerilir).</span>
		<label for="pmp_campaign">Kampanya</label>
		<select id="pmp_campaign" name="pmp[campaign]"><option value="0">— Yok —</option><?php foreach ( $camps as $c ) : ?><option value="<?php echo (int) $c->ID; ?>"<?php selected( $p['campaign'], $c->ID ); ?>><?php echo esc_html( $c->post_title ); ?></option><?php endforeach; ?></select>
		<span class="d">Seçilirse düğme kampanya sayfasına gider ve popup kampanya bitince kendiliğinden kapanır.</span>
		<label for="pmp_button">Düğme metni</label>
		<input type="text" id="pmp_button" name="pmp[button]" value="<?php echo esc_attr( $p['button'] ); ?>" placeholder="Kampanyayı incele / Abone ol">
		<label for="pmp_url">Düğme bağlantısı</label>
		<input type="text" id="pmp_url" name="pmp[url]" value="<?php echo esc_attr( $p['url'] ); ?>" class="large-text" placeholder="/kampanyalar/ ya da https://…">

		<h3>Ne zaman açılsın</h3>
		<label>Tetikleyici</label>
		<span><?php $opt( 'pmp[trigger]', array( 'delay' => 'Sayfa açıldıktan … saniye sonra', 'scroll' => 'Sayfanın %… kaydırılınca', 'exit' => 'Çıkış niyetinde (sayfadan ayrılırken)' ), $p['trigger'] ); ?> <input type="number" name="pmp[value]" value="<?php echo (int) $p['value']; ?>" min="0" max="120" style="width:80px"></span>
		<span class="d">Çıkış niyeti: masaüstünde fare tarayıcının üstüne gidince, mobilde hızlı yukarı kaydırınca. Mobilde Google kuralı gereği popup alttan, ekranın en çok %60'ı kadar açılır.</span>
		<label>Başlangıç / bitiş</label>
		<span><input type="datetime-local" name="pmp[start]" value="<?php echo esc_attr( $dt( $p['start'] ) ); ?>"> — <input type="datetime-local" name="pmp[end]" value="<?php echo esc_attr( $dt( $p['end'] ) ); ?>"></span>
		<label>Sıklık</label>
		<span><?php $opt( 'pmp[freq]', array( 'session' => 'Her ziyarette (oturumda) bir kez', 'days' => '… günde bir kez', 'once' => 'Kapatınca bir daha gösterme' ), $p['freq'] ); ?> <input type="number" name="pmp[days]" value="<?php echo (int) $p['days']; ?>" min="1" max="365" style="width:80px"> gün</span>
		<span class="d">Bülten popup'ında abone olan kişi popup'ı bir daha görmez.</span>
		<label for="pmp_prio">Öncelik (1–10)</label>
		<input type="number" id="pmp_prio" name="pmp[prio]" value="<?php echo (int) $p['prio']; ?>" min="1" max="10" style="width:80px">
		<span class="d">Bir sayfaya birden çok popup uyarsa yalnız önceliği yüksek olan açılır.</span>

		<h3>Nerede ve kime</h3>
		<label for="pmp_target">Sayfalar</label>
		<?php $opt( 'pmp[target]', array( 'all' => 'Tüm site', 'home' => 'Yalnız anasayfa', 'cats' => 'Seçili kategoriler (ve içindeki ürünler)', 'products' => 'Seçili ürünler', 'pages' => 'Seçili sayfalar', 'campaigns' => 'Kampanya sayfaları' ), $p['target'], 'pmp_target' ); ?>
		<label class="pmp-t" data-t="cats" for="pmp_cats">Kategoriler</label>
		<span class="pmp-t" data-t="cats"><select id="pmp_cats" class="wc-enhanced-select" multiple style="width:100%" name="pmp[cats][]" data-placeholder="Kategori seç…"><?php foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) ) as $t ) : ?><option value="<?php echo (int) $t->term_id; ?>"<?php selected( 'cats' === $p['target'] && in_array( (int) $t->term_id, $p['ids'], true ) ); ?>><?php echo esc_html( $t->name ); ?></option><?php endforeach; ?></select></span>
		<label class="pmp-t" data-t="products">Ürünler</label>
		<span class="pmp-t" data-t="products"><select class="wc-product-search" multiple style="width:100%" name="pmp[products][]" data-placeholder="Ürün ara…" data-action="woocommerce_json_search_products"><?php if ( 'products' === $p['target'] ) { foreach ( $p['ids'] as $pid ) { $pp = wc_get_product( $pid ); if ( $pp ) { echo '<option value="' . (int) $pid . '" selected>' . esc_html( wp_strip_all_tags( $pp->get_formatted_name() ) ) . '</option>'; } } } ?></select></span>
		<label class="pmp-t" data-t="pages" for="pmp_pages">Sayfalar</label>
		<span class="pmp-t" data-t="pages"><select id="pmp_pages" class="wc-enhanced-select" multiple style="width:100%" name="pmp[pages][]" data-placeholder="Sayfa seç…"><?php foreach ( get_pages() as $pg ) : ?><option value="<?php echo (int) $pg->ID; ?>"<?php selected( 'pages' === $p['target'] && in_array( (int) $pg->ID, $p['ids'], true ) ); ?>><?php echo esc_html( $pg->post_title ); ?></option><?php endforeach; ?></select></span>
		<label>Cihaz</label>
		<?php $opt( 'pmp[device]', array( 'all' => 'Hepsi', 'mobile' => 'Yalnız mobil/tablet', 'desktop' => 'Yalnız masaüstü' ), $p['device'] ); ?>
		<label>Kime</label>
		<?php $opt( 'pmp[audience]', array( 'all' => 'Herkes', 'guest' => 'Yalnız üye olmayanlar', 'member' => 'Yalnız üyeler' ), $p['audience'] ); ?>
		<label>Ziyaretçi</label>
		<?php $opt( 'pmp[visitor]', array( 'all' => 'Herkes', 'new' => 'Siteye ilk kez gelenler', 'returning' => 'Tekrar gelenler' ), $p['visitor'] ); ?>
		<span class="d">Sepet, ödeme, sipariş tamamlandı ve Hesabım sayfalarında popup hiç açılmaz.</span>

		<h3 class="pmp-nl">Hoş geldin kuponu (yalnız bülten türü)</h3>
		<label class="pmp-nl">Kupon</label>
		<label class="pmp-nl" style="font-weight:400"><input type="checkbox" name="pmp[coupon][on]" value="1"<?php checked( $p['coupon']['on'] ); ?>> Yeni aboneye kişiye özel, tek kullanımlık kupon ver (ekranda ve e-postada)</label>
		<label class="pmp-nl">İndirim</label>
		<span class="pmp-nl"><input type="number" name="pmp[coupon][amount]" value="<?php echo esc_attr( (string) $p['coupon']['amount'] ); ?>" min="0" step="0.01" style="width:100px"> <?php $opt( 'pmp[coupon][kind]', array( 'percent' => '% (yüzde)', 'fixed_cart' => '₺ (sabit tutar)' ), $p['coupon']['kind'] ); ?></span>
		<label class="pmp-nl">Geçerlilik / en az sepet</label>
		<span class="pmp-nl"><input type="number" name="pmp[coupon][days]" value="<?php echo (int) $p['coupon']['days']; ?>" min="1" max="365" style="width:80px"> gün · en az <input type="number" name="pmp[coupon][min]" value="<?php echo esc_attr( (string) $p['coupon']['min'] ); ?>" min="0" step="0.01" style="width:100px"> ₺</span>
		<span class="d pmp-nl">Kod yalnız bu e-postayla, bir kez kullanılabilir. Daha önce üye olmuş ya da sipariş vermiş e-postaya kod verilmez.</span>
	</div>
	<script>
	(function(){var t=document.getElementById('pmp_target'),ty=document.getElementById('pmp_type');function u(){document.querySelectorAll('.pmp-t').forEach(function(e){e.style.display=e.getAttribute('data-t')===t.value?'':'none';});document.querySelectorAll('.pmp-nl').forEach(function(e){e.style.display=ty.value==='newsletter'?'':'none';});}t.addEventListener('change',u);ty.addEventListener('change',u);u();})();
	</script>
	<?php
}

add_action(
	'save_post_' . PM_POPUP,
	static function ( int $id ) {
		if ( ! isset( $_POST['pm_popup_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pm_popup_nonce'] ) ), 'pm_popup_save' ) || ! current_user_can( 'manage_woocommerce' ) || wp_is_post_autosave( $id ) ) {
			return;
		}
		$in  = (array) wp_unslash( $_POST['pmp'] ?? array() ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- alan alan aşağıda.
		$ts  = static function ( $v ): int {
			$v = sanitize_text_field( (string) $v );
			$d = '' !== $v ? date_create_immutable( $v, wp_timezone() ) : false;
			return $d ? $d->getTimestamp() : 0;
		};
		$url = trim( (string) ( $in['url'] ?? '' ) );
		$url = '' === $url ? '' : ( 0 === strpos( $url, '/' ) && 0 !== strpos( $url, '//' ) ? esc_url_raw( home_url( $url ) ) : esc_url_raw( $url, array( 'http', 'https' ) ) );
		$tgt = sanitize_key( (string) ( $in['target'] ?? 'all' ) );
		$ids = array( 'cats' => $in['cats'] ?? array(), 'products' => $in['products'] ?? array(), 'pages' => $in['pages'] ?? array() )[ $tgt ] ?? array();
		$cp  = (array) ( $in['coupon'] ?? array() );
		$p   = PopupRules::normalize(
			array(
				'type'     => sanitize_key( (string) ( $in['type'] ?? '' ) ),
				'title'    => sanitize_text_field( (string) ( $in['title'] ?? '' ) ),
				'text'     => sanitize_textarea_field( (string) ( $in['text'] ?? '' ) ),
				'button'   => sanitize_text_field( (string) ( $in['button'] ?? '' ) ),
				'url'      => $url,
				'campaign' => absint( $in['campaign'] ?? 0 ),
				'trigger'  => sanitize_key( (string) ( $in['trigger'] ?? '' ) ),
				'value'    => absint( $in['value'] ?? 0 ),
				'target'   => $tgt,
				'ids'      => array_map( 'absint', (array) $ids ),
				'device'   => sanitize_key( (string) ( $in['device'] ?? '' ) ),
				'audience' => sanitize_key( (string) ( $in['audience'] ?? '' ) ),
				'visitor'  => sanitize_key( (string) ( $in['visitor'] ?? '' ) ),
				'start'    => $ts( $in['start'] ?? '' ),
				'end'      => $ts( $in['end'] ?? '' ),
				'freq'     => sanitize_key( (string) ( $in['freq'] ?? '' ) ),
				'days'     => absint( $in['days'] ?? 7 ),
				'prio'     => absint( $in['prio'] ?? 5 ),
				'coupon'   => array(
					'on'     => ! empty( $cp['on'] ),
					'kind'   => sanitize_key( (string) ( $cp['kind'] ?? 'percent' ) ),
					'amount' => (float) ( $cp['amount'] ?? 10 ),
					'days'   => absint( $cp['days'] ?? 14 ),
					'min'    => (float) ( $cp['min'] ?? 0 ),
				),
			)
		);
		unset( $p['id'], $p['image'], $p['camp_end'] );
		update_post_meta( $id, '_pmp', wp_slash( wp_json_encode( $p, JSON_UNESCAPED_UNICODE ) ) );
		delete_transient( 'pm_popups' );
	}
);

// Liste sütunları: tür, durum, gösterim, tıklama, kayıt.
add_filter(
	'manage_' . PM_POPUP . '_posts_columns',
	static fn( $c ) => array( 'cb' => $c['cb'], 'title' => 'Popup', 'pmp_type' => 'Tür', 'pmp_state' => 'Durum', 'pmp_views' => 'Gösterim', 'pmp_clicks' => 'Tıklama', 'pmp_signups' => 'Kayıt', 'date' => $c['date'] )
);
add_action(
	'manage_' . PM_POPUP . '_posts_custom_column',
	static function ( $col, $id ) {
		$p = pm_popup( (int) $id );
		switch ( $col ) {
			case 'pmp_type':
				echo esc_html( array( 'campaign' => 'Kampanya', 'newsletter' => 'Bülten' . ( $p['coupon']['on'] ? ' + kupon' : '' ), 'info' => 'Duyuru' )[ $p['type'] ] );
				break;
			case 'pmp_state':
				$now = time();
				if ( 'publish' !== get_post_status( $id ) ) {
					echo 'Taslak';
				} elseif ( $p['start'] > $now ) {
					echo esc_html( wp_date( 'd.m.Y H:i', $p['start'] ) . ' başlayacak' );
				} elseif ( ! PopupRules::active( $p, $now ) ) {
					echo 'Bitti';
				} else {
					echo '<b style="color:#1e6b34">Yayında</b>';
				}
				break;
			case 'pmp_views':
			case 'pmp_clicks':
			case 'pmp_signups':
				$n = (int) get_post_meta( $id, '_' . $col, true );
				$v = (int) get_post_meta( $id, '_pmp_views', true );
				echo esc_html( number_format_i18n( $n ) ) . ( 'pmp_views' !== $col && $v ? ' <span style="color:#646970">(%' . esc_html( number_format_i18n( 100 * $n / $v, 1 ) ) . ')</span>' : '' ); // phpcs:ignore WordPress.Security.EscapeOutput
				break;
		}
	},
	10,
	2
);
