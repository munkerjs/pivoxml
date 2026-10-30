<?php
/**
 * Havale / EFT (WooCommerce "Doğrudan banka havalesi" = bacs):
 * - Ödeme adımında banka seçimi (zorunlu). Alan adı ve sipariş metaları eski temayla aynı
 *   (customer_chosen_bank → _chosen_bank_index, _chosen_bank_name) → eski siparişler de doğru görünür.
 * - Sipariş alındı + Hesabım → sipariş ayrıntısı: seçilen bankanın IBAN'ı, tutar, "açıklamaya sipariş no" talimatı,
 *   son ödeme tarihi ve havale bildirim formu.
 * - X gün içinde ödenmeyen havale siparişleri otomatik iptal (Pivomart → Sepet ve ödeme; 0 = kapalı). Güvenlik:
 *   yalnız ayarın açıldığı andan SONRA verilen siparişler; bildirim gönderilmiş sipariş iptal edilmez.
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** BACS hesapları (Woo ayarı). */
function pm_bacs_accounts(): array {
	$s   = (array) get_option( 'woocommerce_bacs_settings', array() );
	$raw = ! empty( $s['accounts'] ) ? $s['accounts'] : get_option( 'woocommerce_bacs_accounts', array() );
	$out = array();
	foreach ( (array) $raw as $i => $a ) {
		$iban = strtoupper( preg_replace( '/\s+/', '', (string) ( $a['iban'] ?? '' ) ) );
		if ( '' === $iban ) {
			continue;
		}
		$out[ (int) $i ] = array(
			'bank'   => trim( (string) ( $a['bank_name'] ?? '' ) ) ?: 'Banka',
			'holder' => (string) ( $a['account_name'] ?? '' ),
			'iban'   => $iban,
			'pretty' => trim( chunk_split( $iban, 4, ' ' ) ),
		);
	}
	return $out;
}

function pm_bacs_cancel_days(): int {
	return max( 0, min( 30, (int) Settings::get( 'cart.bacs_cancel_days', 0 ) ) );
}

/** Siparişin ödeme son tarihi (otomatik iptal açıksa), yoksa null. */
function pm_bacs_deadline( WC_Order $o ): ?int {
	$d = pm_bacs_cancel_days();
	if ( ! $d || ! $o->get_date_created() || $o->get_date_created()->getTimestamp() < (int) get_option( 'pm_bacs_cancel_since', PHP_INT_MAX ) ) {
		return null;
	}
	return $o->get_date_created()->getTimestamp() + $d * DAY_IN_SECONDS;
}

/* ───── Ödeme adımı: banka seçimi ───── */

add_filter(
	'woocommerce_gateway_description',
	static function ( $desc, $id ) {
		if ( 'bacs' !== $id || ! is_checkout() ) {
			return $desc;
		}
		$acc = pm_bacs_accounts();
		if ( ! $acc ) {
			return $desc;
		}
		$sel = isset( $_POST['customer_chosen_bank'] ) ? (string) absint( wp_unslash( $_POST['customer_chosen_bank'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification -- ödeme formu Woo nonce'u ile.
		$h   = '<div class="pm-bacs-pick"><p class="pm-bacs-pick__t">Ödeme yapacağınız bankayı seçin</p><div class="pm-bacs-pick__l" role="radiogroup">';
		foreach ( $acc as $i => $a ) {
			$h .= '<label class="pm-bacs-pick__o"><input type="radio" name="customer_chosen_bank" value="' . (int) $i . '"' . checked( $sel, (string) $i, false ) . ' /><span><b>' . esc_html( $a['bank'] ) . '</b><small>' . esc_html( $a['pretty'] ) . '</small></span></label>';
		}
		$h .= '</div>';
		$days = pm_bacs_cancel_days();
		$h   .= '<p class="pm-bacs-pick__n">IBAN ve talimat sipariş sonrası gösterilir. Havale açıklamasına <b>sipariş numaranızı</b> yazmanız yeterli.' . ( $days ? ' Ödeme ' . (int) $days . ' gün içinde ulaşmazsa sipariş otomatik iptal edilir.' : '' ) . '</p></div>';
		return wp_kses_post( wpautop( $desc ) ) . $h;
	},
	10,
	2
);
add_action(
	'woocommerce_checkout_process',
	static function () {
		// phpcs:disable WordPress.Security.NonceVerification -- Woo ödeme işleyicisi nonce'u doğrular.
		if ( 'bacs' === ( $_POST['payment_method'] ?? '' ) && pm_bacs_accounts() && ( ! isset( $_POST['customer_chosen_bank'] ) || ! isset( pm_bacs_accounts()[ absint( $_POST['customer_chosen_bank'] ) ] ) ) ) {
			wc_add_notice( 'Lütfen havale yapacağınız bankayı seçin.', 'error' );
		}
		// phpcs:enable
	}
);
add_action(
	'woocommerce_checkout_create_order',
	static function ( WC_Order $o ) {
		// phpcs:disable WordPress.Security.NonceVerification
		if ( 'bacs' !== $o->get_payment_method() || ! isset( $_POST['customer_chosen_bank'] ) ) {
			return;
		}
		$i   = absint( $_POST['customer_chosen_bank'] );
		// phpcs:enable
		$acc = pm_bacs_accounts();
		if ( isset( $acc[ $i ] ) ) {
			$o->update_meta_data( '_chosen_bank_index', $i );
			$o->update_meta_data( '_chosen_bank_name', $acc[ $i ]['bank'] );
		}
	}
);

/* ───── Sipariş alındı + sipariş ayrıntısı: talimat + bildirim formu ───── */

// Woo'nun tüm hesapları sıralayan tablosu yerine seçilen bankaya özel talimat kartı.
add_action(
	'init',
	static function () {
		$gws = function_exists( 'WC' ) && WC()->payment_gateways() ? WC()->payment_gateways()->payment_gateways() : array();
		if ( isset( $gws['bacs'] ) ) {
			remove_action( 'woocommerce_thankyou_bacs', array( $gws['bacs'], 'thankyou_page' ) );
		}
	},
	20
);

function pm_bacs_box( WC_Order $o ): void {
	if ( 'bacs' !== $o->get_payment_method() || ! $o->has_status( array( 'on-hold', 'pending' ) ) ) {
		return;
	}
	$acc  = pm_bacs_accounts();
	$i    = $o->get_meta( '_chosen_bank_index' );
	$show = '' !== (string) $i && isset( $acc[ (int) $i ] ) ? array( (int) $i => $acc[ (int) $i ] ) : $acc;
	$dl   = pm_bacs_deadline( $o );
	$sent = $o->get_meta( '_pm_bacs_notice' );
	?>
	<section class="pm-bacs">
		<h2 class="pm-bacs__t"><?php echo pm_icon( 'building-bank' ); // phpcs:ignore ?>Havale / EFT ile ödeme</h2>
		<ol class="pm-bacs__steps">
			<li>Aşağıdaki hesaba <b><?php echo wp_kses_post( $o->get_formatted_order_total() ); ?></b> gönderin.</li>
			<li>Açıklama alanına yalnız sipariş numaranızı yazın: <b class="pm-bacs__no"><?php echo esc_html( $o->get_order_number() ); ?></b></li>
			<li>Ödemeyi yaptıktan sonra aşağıdan bildirin; onaylanınca siparişiniz hazırlanmaya başlar.</li>
		</ol>
		<?php if ( $dl ) : ?>
			<p class="pm-bacs__dl"><?php echo pm_icon( 'clock' ); // phpcs:ignore ?><span>Son ödeme tarihi: <b><?php echo esc_html( wp_date( 'd.m.Y H:i', $dl ) ); ?></b> — bu tarihe kadar ödeme ulaşmazsa sipariş otomatik iptal edilir.</span></p>
		<?php endif; ?>
		<div class="pm-bacs__acc">
			<?php foreach ( $show as $a ) : ?>
				<div class="pm-bacs__card">
					<strong><?php echo esc_html( $a['bank'] ); ?></strong>
					<?php if ( $a['holder'] ) : ?><small><?php echo esc_html( $a['holder'] ); ?></small><?php endif; ?>
					<code><?php echo esc_html( $a['pretty'] ); ?></code>
					<button type="button" class="pm-btn pm-btn--sm" data-pm-copy-iban="<?php echo esc_attr( $a['iban'] ); ?>"><?php echo pm_icon( 'copy' ); // phpcs:ignore ?>IBAN'ı kopyala</button>
				</div>
			<?php endforeach; ?>
		</div>
		<?php if ( $sent ) : ?>
			<p class="pm-bacs__ok"><?php echo pm_icon( 'circle-check' ); // phpcs:ignore ?><span>Havale bildiriminiz alındı (<?php echo esc_html( wp_date( 'd.m.Y H:i', (int) $sent ) ); ?>). Ödemeniz kontrol edilince siparişiniz hazırlanmaya başlar.</span></p>
		<?php else : ?>
			<form class="pm-bacs__form" method="post">
				<p class="pm-bacs__ft">Havale bildirimi</p>
				<input type="hidden" name="pm_bacs_notice" value="1" />
				<input type="hidden" name="order" value="<?php echo (int) $o->get_id(); ?>" />
				<input type="hidden" name="key" value="<?php echo esc_attr( $o->get_order_key() ); ?>" />
				<?php wp_nonce_field( 'pm_bacs_notice_' . $o->get_id() ); ?>
				<label>Gönderen ad soyad / firma<input type="text" name="sender" maxlength="120" required value="<?php echo esc_attr( trim( $o->get_billing_first_name() . ' ' . $o->get_billing_last_name() ) ); ?>" /></label>
				<label>Gönderilen banka<select name="bank"><?php foreach ( $acc as $k => $a ) : ?><option value="<?php echo (int) $k; ?>"<?php selected( (string) $i, (string) $k ); ?>><?php echo esc_html( $a['bank'] ); ?></option><?php endforeach; ?></select></label>
				<label>Not (isteğe bağlı)<input type="text" name="note" maxlength="200" placeholder="ör. Saat 14:30'da gönderildi" /></label>
				<button type="submit" class="pm-btn pm-btn--primary">Ödemeyi yaptım, bildir</button>
			</form>
		<?php endif; ?>
	</section>
	<?php
}
add_action( 'woocommerce_thankyou_bacs', static fn( $id ) => ( $o = wc_get_order( $id ) ) && pm_bacs_box( $o ), 5 );
add_action(
	'woocommerce_order_details_before_order_table',
	static function ( $o ) {
		if ( $o instanceof WC_Order && is_wc_endpoint_url( 'view-order' ) ) {
			pm_bacs_box( $o );
		}
	},
	5
);

/**
 * Havale bildirimi: ön yüzde işlenir (misafir siparişte de WooCommerce oturumu ve nonce tutarlı olsun).
 * Yetki: sipariş anahtarı + (hesaplı siparişte) siparişin sahibi; CSRF: nonce.
 */
$pm_bacs_notice = static function () {
	if ( empty( $_POST['pm_bacs_notice'] ) || is_admin() ) { // phpcs:ignore WordPress.Security.NonceVerification
		return;
	}
	$id = absint( $_POST['order'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
	if ( ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['_wpnonce'] ?? '' ) ), 'pm_bacs_notice_' . $id ) ) {
		wc_add_notice( 'Oturum süresi doldu, lütfen sayfayı yenileyip tekrar deneyin.', 'error' );
		return;
	}
	$o   = wc_get_order( $id );
	$key = sanitize_text_field( wp_unslash( $_POST['key'] ?? '' ) );
	if ( ! $o || ! hash_equals( $o->get_order_key(), $key ) || ( $o->get_customer_id() && get_current_user_id() !== $o->get_customer_id() ) ) {
		wp_die( 'Geçersiz istek.', '', array( 'response' => 403 ) );
	}
	$back = is_user_logged_in() ? $o->get_view_order_url() : $o->get_checkout_order_received_url();
	if ( 'bacs' !== $o->get_payment_method() || $o->get_meta( '_pm_bacs_notice' ) ) {
		wp_safe_redirect( $back );
		exit;
	}
	$acc    = pm_bacs_accounts();
	$bank   = $acc[ absint( $_POST['bank'] ?? -1 ) ]['bank'] ?? '';
	$sender = sanitize_text_field( wp_unslash( $_POST['sender'] ?? '' ) );
	$note   = sanitize_text_field( wp_unslash( $_POST['note'] ?? '' ) );
	$o->update_meta_data( '_pm_bacs_notice', time() );
	$o->update_meta_data( '_pm_bacs_notice_data', array( 'sender' => $sender, 'bank' => $bank, 'note' => $note ) );
	$o->save();
	$o->add_order_note( sprintf( 'Müşteri havale bildirimi: %s → %s%s', $sender, $bank, $note ? ' — ' . $note : '' ) );
	wp_mail( get_option( 'admin_email' ), sprintf( 'Havale bildirimi: Sipariş #%s', $o->get_order_number() ), sprintf( "Gönderen: %s\nBanka: %s\nTutar: %s\nNot: %s\n\n%s", $sender, $bank, wp_strip_all_tags( $o->get_formatted_order_total() ), $note, $o->get_edit_order_url() ) );
	wp_safe_redirect( $back );
	exit;
};
add_action( 'wp_loaded', $pm_bacs_notice, 30 );

/* ───── Otomatik iptal ───── */

// Ayar ilk açıldığında başlangıç anı kaydedilir: daha eski siparişler toplu iptal edilmez.
add_action(
	'pm_settings_saved',
	static function () {
		if ( pm_bacs_cancel_days() && ! get_option( 'pm_bacs_cancel_since' ) ) {
			update_option( 'pm_bacs_cancel_since', time(), false );
		} elseif ( ! pm_bacs_cancel_days() ) {
			delete_option( 'pm_bacs_cancel_since' );
		}
	}
);
add_action(
	'init',
	static function () {
		if ( ! wp_next_scheduled( 'pm_bacs_autocancel' ) ) {
			wp_schedule_event( time() + 300, 'hourly', 'pm_bacs_autocancel' );
		}
	}
);
add_action(
	'pm_bacs_autocancel',
	static function () {
		$days  = pm_bacs_cancel_days();
		$since = (int) get_option( 'pm_bacs_cancel_since', 0 );
		if ( ! $days || ! $since ) {
			return;
		}
		$orders = wc_get_orders(
			array(
				'payment_method' => 'bacs',
				'status'         => array( 'on-hold', 'pending' ),
				'date_created'   => $since . '...' . ( time() - $days * DAY_IN_SECONDS ),
				'limit'          => 50,
			)
		);
		foreach ( $orders as $o ) {
			if ( $o->get_meta( '_pm_bacs_notice' ) || $o->is_paid() ) {
				continue; // Müşteri ödediğini bildirdi: yönetici kontrol eder, otomatik iptal edilmez.
			}
			$o->update_status( 'cancelled', sprintf( 'Havale ödemesi %d gün içinde ulaşmadığı için otomatik iptal edildi.', $days ) );
		}
	}
);

/* ───── Yönetim: WooCommerce → Havale Bildirimleri + sipariş listesinde etiket ───── */

/** Havale bildirimi gönderilmiş, onay bekleyen (Beklemede) siparişler. */
function pm_bacs_pending_notices( int $limit = -1, bool $all = false ): array {
	return wc_get_orders(
		array(
			'limit'          => $limit,
			'payment_method' => 'bacs',
			'status'         => $all ? array_keys( wc_get_order_statuses() ) : array( 'wc-on-hold' ),
			'meta_query'     => array( array( 'key' => '_pm_bacs_notice', 'compare' => 'EXISTS' ) ), // phpcs:ignore WordPress.DB.SlowDBQuery
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
}

add_action(
	'admin_menu',
	static function () {
		$n = count( pm_bacs_pending_notices( 99, false ) );
		add_submenu_page( 'woocommerce', 'Havale Bildirimleri', 'Havale Bildirimleri' . ( $n ? ' <span class="awaiting-mod">' . (int) $n . '</span>' : '' ), 'edit_shop_orders', 'pm-bacs-notices', 'pm_bacs_notices_page' );
	},
	60
);

function pm_bacs_notices_page(): void {
	if ( ! current_user_can( 'edit_shop_orders' ) ) {
		return;
	}
	$all    = ! empty( $_GET['all'] ); // phpcs:ignore WordPress.Security.NonceVerification
	$orders = pm_bacs_pending_notices( 200, $all );
	$base   = admin_url( 'admin.php?page=pm-bacs-notices' );
	?>
	<div class="wrap">
		<h1>Havale Bildirimleri</h1>
		<p class="description">Müşterinin "Havale yaptım" bildirimi gönderdiği siparişler. Ödemeyi banka hesabında görünce siparişi açıp durumunu <b>Hazırlanıyor</b> yapın; müşteriye e-posta gider.</p>
		<ul class="subsubsub">
			<li><a href="<?php echo esc_url( $base ); ?>"<?php echo $all ? '' : ' class="current"'; ?>>Onay bekleyenler</a> |</li>
			<li><a href="<?php echo esc_url( add_query_arg( 'all', 1, $base ) ); ?>"<?php echo $all ? ' class="current"' : ''; ?>>Tümü</a></li>
		</ul>
		<table class="widefat striped" style="clear:both;margin-top:12px">
			<thead><tr><th>Sipariş</th><th>Müşteri</th><th>Tutar</th><th>Gönderen</th><th>Banka</th><th>Not</th><th>Bildirim</th><th>Durum</th></tr></thead>
			<tbody>
			<?php if ( ! $orders ) : ?>
				<tr><td colspan="8"><?php echo $all ? 'Henüz havale bildirimi yok.' : 'Onay bekleyen havale bildirimi yok.'; ?></td></tr>
			<?php endif; ?>
			<?php foreach ( $orders as $o ) : ?>
				<?php $d = (array) $o->get_meta( '_pm_bacs_notice_data' ); ?>
				<tr>
					<td><a href="<?php echo esc_url( $o->get_edit_order_url() ); ?>"><b>#<?php echo esc_html( $o->get_order_number() ); ?></b></a></td>
					<td><?php echo esc_html( $o->get_formatted_billing_full_name() ); ?></td>
					<td><?php echo wp_kses_post( $o->get_formatted_order_total() ); ?></td>
					<td><?php echo esc_html( $d['sender'] ?? '' ); ?></td>
					<td><?php echo esc_html( $d['bank'] ?? (string) $o->get_meta( '_chosen_bank_name' ) ); ?></td>
					<td><?php echo esc_html( $d['note'] ?? '' ); ?></td>
					<td><?php echo esc_html( wp_date( 'd.m.Y H:i', (int) $o->get_meta( '_pm_bacs_notice' ) ) ); ?></td>
					<td><?php echo esc_html( wc_get_order_status_name( $o->get_status() ) ); ?></td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
	</div>
	<?php
}

// Sipariş listesi: Beklemedeki havale siparişinde bildirim varsa "Havale bildirimi var" etiketi (HPOS + eski liste).
$pm_bacs_col = static function ( array $cols ): array {
	$out = array();
	foreach ( $cols as $k => $v ) {
		$out[ $k ] = $v;
		if ( 'order_status' === $k ) {
			$out['pm_bacs'] = 'Havale';
		}
	}
	return $out;
};
$pm_bacs_cell = static function ( $col, $order ) {
	if ( 'pm_bacs' !== $col ) {
		return;
	}
	$o = $order instanceof WC_Order ? $order : wc_get_order( $order );
	if ( ! $o || 'bacs' !== $o->get_payment_method() ) {
		return;
	}
	if ( $o->get_meta( '_pm_bacs_notice' ) ) {
		echo $o->has_status( 'on-hold' ) ? '<mark class="pm-bacs-flag">Havale bildirimi var</mark>' : '<span class="pm-bacs-flag is-done">Bildirildi</span>';
	} elseif ( $o->has_status( 'on-hold' ) ) {
		echo '<span class="pm-bacs-flag is-wait">Bildirim yok</span>';
	}
};
add_filter( 'manage_woocommerce_page_wc-orders_columns', $pm_bacs_col, 20 );
add_action( 'manage_woocommerce_page_wc-orders_custom_column', $pm_bacs_cell, 10, 2 );
add_filter( 'manage_edit-shop_order_columns', $pm_bacs_col, 20 );
add_action( 'manage_shop_order_posts_custom_column', $pm_bacs_cell, 10, 2 );
add_action(
	'admin_head',
	static function () {
		$sc = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $sc || ! in_array( $sc->id, array( 'woocommerce_page_wc-orders', 'edit-shop_order' ), true ) ) {
			return;
		}
		echo '<style>.pm-bacs-flag{display:inline-block;padding:3px 8px;border-radius:4px;font-size:12px;line-height:1.4;font-weight:600;background:#fcf0d4;color:#8a5a00;white-space:nowrap}.pm-bacs-flag.is-done{background:#e6f4ea;color:#1e6b34;font-weight:500}.pm-bacs-flag.is-wait{background:transparent;color:#8c8f94;font-weight:400;padding:0}.column-pm_bacs{width:150px}</style>';
	}
);

