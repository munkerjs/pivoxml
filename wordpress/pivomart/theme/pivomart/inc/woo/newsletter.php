<?php
/**
 * Bülten aboneliği (e-posta ile kampanya duyuruları).
 *  - Kayıt: REST (aynı kaynak + bal küpü + hız sınırı), işaretlenmemiş açık rıza kutusu zorunlu (6563 / KVKK).
 *  - Her kayıtta rıza metni ve tarihi saklanır; ayrılan kişi silinmez, "Ayrıldı" (RET) olarak kalır (kanıt).
 *  - Hoş geldin e-postasında tek tıkla ayrılma bağlantısı.
 *  - Yönetim: Pivomart → Bülten aboneleri (liste, arama, ayrıldı işaretle, sil, CSV — İYS sütunlarıyla).
 * Abonelik kaynağı (source): bileşenin bulunduğu yer, ör. "kampanyalar", "footer", "popup:12".
 *
 * @package Pivomart
 */

use Pivomart\Newsletter;

defined( 'ABSPATH' ) || exit;

const PM_NL_CONSENT = 'Kampanya, indirim ve yeniliklerden e-posta ile haberdar olmak için ticari elektronik ileti almayı kabul ediyorum. Dilediğim zaman e-postalardaki bağlantıyla ayrılabilirim.';

/** Onay kutusu metni (Pivomart → Metinler, nl_consent). Gösterilen metnin aynısı abonenin kaydına yazılır; boşsa varsayılan. */
function pm_nl_consent(): string {
	$t = trim( pm_txt( 'nl_consent' ) );
	return '' !== $t ? $t : PM_NL_CONSENT;
}

/**
 * Aboneliği kaydeder ya da ayrılmış aboneliği yeniden açar.
 *
 * @return string 'new' | 'renew' | 'exists' | '' (geçersiz e-posta)
 */
function pm_nl_subscribe( string $email, string $source ): string {
	global $wpdb;
	$email = Newsletter::email( $email );
	if ( '' === $email ) {
		return '';
	}
	$t    = $wpdb->prefix . 'pm_subscribers';
	$row  = $wpdb->get_row( $wpdb->prepare( "SELECT id, status FROM {$t} WHERE email = %s", $email ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$data = array(
		'status'       => 1,
		'source'       => substr( sanitize_key( $source ), 0, 40 ),
		'consent_text' => pm_nl_consent(),
		'consent_at'   => time(),
		'unsub_at'     => 0,
	);
	if ( $row && 1 === (int) $row->status ) {
		return 'exists';
	}
	if ( $row ) {
		$wpdb->update( $t, $data, array( 'id' => (int) $row->id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return 'renew';
	}
	$wpdb->insert( $t, array_merge( $data, array( 'email' => $email, 'token' => wp_generate_password( 32, false ) ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return 'new';
}

/** Ayrılma bağlantısı. */
function pm_nl_unsub_url( string $email ): string {
	global $wpdb;
	$token = (string) $wpdb->get_var( $wpdb->prepare( "SELECT token FROM {$wpdb->prefix}pm_subscribers WHERE email = %s", Newsletter::email( $email ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	return '' === $token ? '' : add_query_arg( 'pm_nl_unsub', $token, home_url( '/' ) );
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'pivomart/v1',
			'/newsletter',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true', // Misafir; korumalar aşağıda (aynı kaynak, bal küpü, hız sınırı).
				'callback'            => 'pm_nl_rest',
				'args'                => array(
					'email'   => array( 'type' => 'string', 'required' => true ),
					'consent' => array( 'type' => 'boolean', 'required' => true ),
					'source'  => array( 'type' => 'string' ),
				),
			)
		);
	}
);

function pm_nl_rest( WP_REST_Request $r ) {
	$ok = array( 'ok' => true, 'message' => pm_txt( 'nl_ok' ) );
	if ( ! pm_same_origin() ) {
		return new WP_Error( 'pm_origin', pm_txt( 'nl_err_origin' ), array( 'status' => 403 ) );
	}
	if ( '' !== (string) $r->get_param( 'website' ) ) { // bal küpü
		return rest_ensure_response( $ok );
	}
	$ip  = substr( preg_replace( '/[^0-9a-f:.]/i', '', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) ), 0, 45 ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$key = 'pm_nl_' . md5( $ip );
	$n   = (int) get_transient( $key );
	if ( $n >= 8 ) {
		return new WP_Error( 'pm_rate', pm_txt( 'nl_err_rate' ), array( 'status' => 429 ) );
	}
	set_transient( $key, $n + 1, HOUR_IN_SECONDS );
	if ( true !== $r->get_param( 'consent' ) ) {
		return new WP_Error( 'pm_consent', pm_txt( 'nl_err_consent' ), array( 'status' => 400 ) );
	}
	$email = (string) $r->get_param( 'email' );
	$pid   = absint( $r->get_param( 'popup' ) );
	$popup = $pid && function_exists( 'pm_popup' ) && PM_POPUP === get_post_type( $pid ) && 'publish' === get_post_status( $pid ) ? pm_popup( $pid ) : null;
	$res   = pm_nl_subscribe( $email, $popup ? 'popup:' . $pid : (string) $r->get_param( 'source' ) );
	if ( '' === $res ) {
		return new WP_Error( 'pm_email', pm_txt( 'nl_err_email' ), array( 'status' => 400 ) );
	}
	$code = '';
	if ( $popup && 'exists' !== $res ) {
		pm_popup_count( $pid, 'signups' );
	}
	// Hoş geldin kuponu: yalnız yeni abone + hesabı/siparişi olmayan e-posta + bu posta kutusuna (ad+1@, a.d@gmail
	// varyasyonları dahil) daha önce kod verilmemiş. Kod YALNIZ e-postayla gider (yanıtta dönmez) ve yanıt her durumda
	// aynıdır — kimin kayıtlı/müşteri olduğu dışarıdan anlaşılmaz, sahte adreslerle kod toplanamaz.
	if ( $popup && 'newsletter' === $popup['type'] && $popup['coupon']['on'] ) {
		$clean  = Newsletter::email( $email );
		$canon  = Newsletter::canonical( $clean );
		$issued = (array) get_option( 'pm_nl_coupon_issued', array() );
		$hash   = md5( $canon );
		if ( 'new' === $res && ! isset( $issued[ $hash ] ) && ! pm_popup_known_customer( $clean ) && ( $canon === $clean || ! pm_popup_known_customer( $canon ) ) ) {
			$code             = pm_popup_coupon( $popup, $clean );
			$issued[ $hash ] = time();
			update_option( 'pm_nl_coupon_issued', $issued, false );
		}
		$ok['message'] = pm_txt( 'nl_ok_coupon' );
	}
	// Var olan abonelik için de aynı yanıt (listede kimin olduğu dışarıdan anlaşılmasın); e-posta yalnız yeni/yenilenen kayda.
	if ( 'exists' !== $res ) {
		$site = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
		$gift = '';
		if ( $code ) {
			$c    = $popup['coupon'];
			$gift = pm_txt(
				'nl_mail_gift',
				array(
					'indirim'   => 'percent' === $c['kind'] ? '%' . wc_format_localized_decimal( (string) $c['amount'] ) : wp_strip_all_tags( wc_price( $c['amount'] ) ),
					'kod'       => $code,
					'tarih'     => wp_date( 'd.m.Y', time() + $c['days'] * DAY_IN_SECONDS ),
					'alt_sinir' => $c['min'] > 0 ? pm_txt( 'nl_mail_gift_min', array( 'tutar' => wp_strip_all_tags( wc_price( $c['min'] ) ) ) ) : '',
				)
			);
			$gift = '' !== $gift ? $gift . "\n\n" : '';
		}
		$body = pm_txt(
			'nl_mail_body',
			array(
				'site'        => $site,
				'hediye'      => $gift,
				'kampanyalar' => (string) get_post_type_archive_link( PM_CAMPAIGN ),
				'ayrilma'     => pm_nl_unsub_url( $email ),
			)
		);
		if ( '' !== $body ) { // Yönetici metni boşalttıysa hoş geldin e-postası gönderilmez.
			$subj = pm_txt( 'nl_mail_subject', array( 'site' => $site ) );
			wp_mail( Newsletter::email( $email ), '' !== $subj ? $subj : $site, $body );
		}
	}
	return rest_ensure_response( $ok );
}

// Ayrılma bağlantısı: satır silinmez, "Ayrıldı" olur (ret kanıtı).
add_action(
	'template_redirect',
	static function () {
		if ( empty( $_GET['pm_nl_unsub'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		global $wpdb;
		$token = preg_replace( '/[^A-Za-z0-9]/', '', (string) wp_unslash( $_GET['pm_nl_unsub'] ) ); // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
		if ( 32 === strlen( $token ) ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}pm_subscribers SET status = 0, unsub_at = %d WHERE token = %s AND status = 1", time(), $token ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
		wp_die( esc_html( pm_txt( 'nl_unsub_done' ) ), esc_html( get_bloginfo( 'name' ) ), array( 'response' => 200 ) );
	}
);

/* ───────────── Yönetim: Pivomart → Bülten aboneleri ───────────── */

add_action(
	'admin_menu',
	static function () {
		add_submenu_page( 'pivomart', 'Bülten aboneleri', 'Bülten aboneleri', 'manage_woocommerce', 'pm-subscribers', 'pm_nl_admin_page' );
	},
	20
);

function pm_nl_admin_page(): void {
	if ( ! current_user_can( 'manage_woocommerce' ) ) {
		return;
	}
	global $wpdb;
	$t      = $wpdb->prefix . 'pm_subscribers';
	$q      = isset( $_GET['s'] ) ? sanitize_text_field( wp_unslash( $_GET['s'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$paged  = max( 1, absint( $_GET['paged'] ?? 1 ) ); // phpcs:ignore WordPress.Security.NonceVerification
	$per    = 50;
	$like   = '%' . $wpdb->esc_like( $q ) . '%'; // Boş aramada '%%' → tümü.
	$total  = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$t} WHERE email LIKE %s", $like ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$rows   = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$t} WHERE email LIKE %s ORDER BY id DESC LIMIT %d OFFSET %d", $like, $per, ( $paged - 1 ) * $per ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$active = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$t} WHERE status = 1" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$gone   = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$t} WHERE status = 0" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$act    = static fn( string $do, int $id ): string => wp_nonce_url( add_query_arg( array( 'action' => 'pm_nl_row', 'do' => $do, 'id' => $id ), admin_url( 'admin-post.php' ) ), 'pm_nl_row_' . $id );
	$msg    = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	?>
	<div class="wrap">
		<h1 class="wp-heading-inline">Bülten aboneleri</h1>
		<a class="page-title-action" href="<?php echo esc_url( wp_nonce_url( admin_url( 'admin-post.php?action=pm_nl_csv' ), 'pm_nl_csv' ) ); ?>">CSV indir</a>
		<?php if ( 'unsub' === $msg || 'del' === $msg ) : ?>
			<div class="notice notice-success is-dismissible"><p><?php echo esc_html( 'unsub' === $msg ? 'Abonelik "Ayrıldı" olarak işaretlendi.' : 'Kayıt kalıcı olarak silindi.' ); ?></p></div>
		<?php endif; ?>
		<p><b><?php echo esc_html( number_format_i18n( $active ) ); ?></b> abone · <?php echo esc_html( number_format_i18n( $gone ) ); ?> ayrılan</p>
		<p class="description" style="max-width:760px">Kampanya e-postasını yalnız <b>Abone</b> durumundakilere gönderin ve her e-postaya ayrılma yolu ekleyin. E-posta ile "ayrılmak istiyorum" diyenleri burada <b>Ayrıldı</b> olarak işaretleyin. Ticari ileti gönderen işletmeler için onayların İleti Yönetim Sistemi'ne (İYS) yüklenmesi gerekir; CSV'deki "İYS" sütunları bunun içindir. Silme yalnız kişi verisinin silinmesini isterse kullanılmalı (ayrılma kanıtı da silinir).</p>
		<form method="get" style="margin:12px 0">
			<input type="hidden" name="page" value="pm-subscribers">
			<input type="search" name="s" value="<?php echo esc_attr( $q ); ?>" placeholder="E-posta ara">
			<button class="button">Ara</button>
		</form>
		<table class="widefat striped">
			<thead><tr><th>E-posta</th><th>Durum</th><th>Kaynak</th><th>Onay tarihi</th><th>Ayrılma tarihi</th><th></th></tr></thead>
			<tbody>
			<?php if ( ! $rows ) : ?>
				<tr><td colspan="6">Henüz abone yok. Kampanyalar sayfasındaki bülten kutusundan gelen kayıtlar burada görünür.</td></tr>
			<?php endif; ?>
			<?php foreach ( $rows as $r ) : ?>
				<tr>
					<td><?php echo esc_html( $r->email ); ?></td>
					<td><?php echo 1 === (int) $r->status ? '<span style="color:#11683a;font-weight:600">Abone</span>' : '<span style="color:#8a8a8a">Ayrıldı</span>'; ?></td>
					<td><?php echo esc_html( $r->source ); ?></td>
					<td><?php echo esc_html( wp_date( 'd.m.Y H:i', (int) $r->consent_at ) ); ?></td>
					<td><?php echo $r->unsub_at ? esc_html( wp_date( 'd.m.Y H:i', (int) $r->unsub_at ) ) : '—'; ?></td>
					<td style="text-align:right">
						<?php if ( 1 === (int) $r->status ) : ?><a href="<?php echo esc_url( $act( 'unsub', (int) $r->id ) ); ?>">Ayrıldı olarak işaretle</a> · <?php endif; ?>
						<a href="<?php echo esc_url( $act( 'del', (int) $r->id ) ); ?>" style="color:#b32d2e" onclick="return confirm('Bu kayıt kalıcı olarak silinsin mi?')">Sil</a>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<?php
		$pages = (int) ceil( $total / $per );
		if ( $pages > 1 ) {
			echo '<div class="tablenav"><div class="tablenav-pages">' . wp_kses_post( paginate_links( array( 'base' => add_query_arg( 'paged', '%#%' ), 'format' => '', 'current' => $paged, 'total' => $pages ) ) ) . '</div></div>';
		}
		?>
	</div>
	<?php
}

add_action(
	'admin_post_pm_nl_row',
	static function () {
		$id = absint( $_GET['id'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! current_user_can( 'manage_woocommerce' ) || ! $id ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_nl_row_' . $id );
		global $wpdb;
		$t  = $wpdb->prefix . 'pm_subscribers';
		$do = sanitize_key( wp_unslash( $_GET['do'] ?? '' ) );
		if ( 'unsub' === $do ) {
			$wpdb->update( $t, array( 'status' => 0, 'unsub_at' => time() ), array( 'id' => $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		} elseif ( 'del' === $do ) {
			$wpdb->delete( $t, array( 'id' => $id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
		wp_safe_redirect( add_query_arg( array( 'page' => 'pm-subscribers', 'pm_msg' => $do ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

// CSV: Excel'de Türkçe karakterler doğru açılsın diye UTF-8 BOM + noktalı virgül ayırıcı.
add_action(
	'admin_post_pm_nl_csv',
	static function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_nl_csv' );
		global $wpdb;
		$rows = $wpdb->get_results( "SELECT email, status, source, consent_at, unsub_at FROM {$wpdb->prefix}pm_subscribers ORDER BY id" ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		nocache_headers();
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="bulten-aboneleri-' . wp_date( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		fwrite( $out, "\xEF\xBB\xBF" ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		foreach ( Newsletter::csv_rows( (array) $rows, wp_timezone_string() ) as $line ) {
			fputcsv( $out, $line, ';' );
		}
		fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		exit;
	}
);
