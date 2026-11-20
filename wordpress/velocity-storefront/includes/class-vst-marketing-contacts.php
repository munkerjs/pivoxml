<?php
/** İzinli bülten kayıtları. Sipariş verilerini içe almaz; e-posta göndermez. */
if ( ! defined( 'ABSPATH' ) ) { exit; }

final class VST_Marketing_Contacts {
	const SCHEMA_VERSION = '1';
	const CONSENT_VERSION = '2026-10-01';
	const CONSENT_TEXT = 'Bu mağazanın kampanya ve ürün haberlerini e-posta ile almak istiyorum. İznimi dilediğim zaman geri çekebilirim.';
	const SLUG = 'velocity-marketing-contacts';

	public static function hooks() {
		add_action( 'admin_init', array( __CLASS__, 'install' ) );
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 20 );
		add_shortcode( 'velocity_newsletter', array( __CLASS__, 'shortcode' ) );
		foreach ( array( 'admin_post_', 'admin_post_nopriv_' ) as $prefix ) {
			add_action( $prefix . 'vst_newsletter_subscribe', array( __CLASS__, 'subscribe' ) );
			add_action( $prefix . 'vst_newsletter_unsubscribe', array( __CLASS__, 'unsubscribe' ) );
		}
		add_action( 'admin_post_vst_contacts_export', array( __CLASS__, 'export' ) );
		add_action( 'admin_post_vst_contacts_update', array( __CLASS__, 'update' ) );
	}

	private static function table() { global $wpdb; return $wpdb->prefix . 'vst_marketing_contacts'; }

	/** Blog öneki multisite sitelerini ayırır; sürüm yalnız başarılı kurulumda ilerler. */
	public static function install() {
		global $wpdb;
		if ( self::SCHEMA_VERSION === get_option( 'vst_contacts_schema' ) ) { return true; }
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$table = self::table();
		dbDelta( "CREATE TABLE $table (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			email varchar(254) NOT NULL,
			email_hash char(64) NOT NULL,
			status varchar(20) NOT NULL DEFAULT 'subscribed',
			source varchar(32) NOT NULL,
			consent_version varchar(32) NOT NULL,
			consent_text text NOT NULL,
			consented_at datetime NOT NULL,
			withdrawn_at datetime DEFAULT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY email_hash (email_hash),
			KEY status_id (status,id)
		) " . $wpdb->get_charset_collate() . ';' );
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) ) !== $table ) { return false; }
		update_option( 'vst_contacts_schema', self::SCHEMA_VERSION, false );
		return true;
	}

	public static function menu() {
		add_submenu_page( 'velocity', 'Pazarlama Kişileri', 'Pazarlama Kişileri', 'manage_options', self::SLUG, array( __CLASS__, 'render' ) );
	}

	/** E-posta adresini değiştiren temizleme yerine geçersiz girdiyi reddet. */
	public static function normalize_email( $raw ) {
		if ( ! is_string( $raw ) ) { return ''; }
		$email = strtolower( trim( $raw ) );
		return strlen( $email ) <= 254 && is_email( $email ) ? $email : '';
	}

	private static function field( $data, $key ) {
		return isset( $data[ $key ] ) && is_string( $data[ $key ] ) ? wp_unslash( $data[ $key ] ) : '';
	}

	public static function shortcode() {
		$id = wp_unique_id( 'vst-newsletter-' );
		ob_start(); ?>
		<form class="vst-newsletter" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="vst_newsletter_subscribe">
			<?php wp_nonce_field( 'vst_newsletter_subscribe', 'vst_nonce' ); ?>
			<p><label for="<?php echo esc_attr( $id ); ?>">E-posta adresiniz</label><br><input id="<?php echo esc_attr( $id ); ?>" type="email" name="email" autocomplete="email" maxlength="254" required></p>
			<p><label><input type="checkbox" name="consent" value="1" required> <?php echo esc_html( self::CONSENT_TEXT ); ?></label></p>
			<?php if ( get_privacy_policy_url() ) : ?><p><a href="<?php echo esc_url( get_privacy_policy_url() ); ?>">Gizlilik ve kişisel veriler</a></p><?php endif; ?>
			<div hidden aria-hidden="true"><label>Bu alanı boş bırakın<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
			<p><button type="submit">Bültene katıl</button></p>
		</form>
		<?php return ob_get_clean();
	}

	private static function require_post() {
		if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) { wp_die( 'Bu işlem için formu kullanın.', '', array( 'response' => 405 ) ); }
	}

	/** Ham IP saklanmaz. Site tuzuyla özetlenen IP için kısa süreli hız sınırı. */
	private static function rate_allowed() {
		$key = 'vst_mc_' . substr( hash_hmac( 'sha256', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ), wp_salt( 'nonce' ) ), 0, 40 );
		$count = (int) get_transient( $key );
		if ( $count >= 5 ) { return false; }
		set_transient( $key, $count + 1, 10 * MINUTE_IN_SECONDS );
		return true;
	}

	public static function subscribe() {
		global $wpdb;
		self::require_post();
		if ( ! wp_verify_nonce( self::field( $_POST, 'vst_nonce' ), 'vst_newsletter_subscribe' ) ) { wp_die( 'Formun süresi doldu. Sayfayı yenileyip tekrar deneyin.', '', array( 'response' => 403 ) ); }
		if ( self::field( $_POST, 'website' ) || ! self::rate_allowed() ) { wp_die( 'Lütfen biraz sonra tekrar deneyin.', '', array( 'response' => 429 ) ); }
		$email = self::normalize_email( self::field( $_POST, 'email' ) );
		if ( ! $email || '1' !== self::field( $_POST, 'consent' ) ) { wp_die( 'Geçerli bir e-posta adresi ve açık bülten izni gereklidir.', '', array( 'response' => 400 ) ); }
		if ( ! self::install() ) { wp_die( 'Kayıt şu anda yapılamıyor.', '', array( 'response' => 503 ) ); }
		// Aynı adresin ilk izni korunur. Kamuya açık form geri çekilen izni tekrar açamaz.
		$result = $wpdb->query( $wpdb->prepare(
			'INSERT INTO ' . self::table() . ' (email,email_hash,status,source,consent_version,consent_text,consented_at) VALUES (%s,%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE id=id',
			$email, hash( 'sha256', $email ), 'subscribed', 'newsletter_shortcode', self::CONSENT_VERSION, self::CONSENT_TEXT, current_time( 'mysql', true )
		) );
		if ( false === $result ) { wp_die( 'Kayıt şu anda yapılamıyor.', '', array( 'response' => 503 ) ); }
		// Adresin kayıtlı olup olmadığını dışarı açıklama.
		wp_die( 'Talebiniz alındı. Daha önce izin verdiyseniz kaydınız korunur; geri çekilmiş izinler bu formdan yeniden açılmaz.', 'Bülten', array( 'response' => 200, 'back_link' => true ) );
	}

	/** Programla izin kaydı (üyelik / ödeme kutusu). İlk izin korunur; geri çekilmiş izin yalnız kişinin yeni
	 *  açık onayıyla (bu kutular) yeniden açılır. @return bool */
	public static function add_consent( $raw_email, $source, $text ) {
		global $wpdb;
		$email = self::normalize_email( $raw_email );
		if ( ! $email || ! self::install() ) { return false; }
		$now = current_time( 'mysql', true );
		return false !== $wpdb->query( $wpdb->prepare(
			'INSERT INTO ' . self::table() . ' (email,email_hash,status,source,consent_version,consent_text,consented_at) VALUES (%s,%s,%s,%s,%s,%s,%s)'
			. " ON DUPLICATE KEY UPDATE status=IF(status='subscribed',status,'subscribed'), withdrawn_at=IF(status='subscribed',withdrawn_at,NULL), consented_at=IF(status='subscribed',consented_at,VALUES(consented_at)), source=IF(status='subscribed',source,VALUES(source))",
			$email, hash( 'sha256', $email ), 'subscribed', sanitize_key( $source ), self::CONSENT_VERSION, $text, $now
		) );
	}

	/** 'subscribed' | 'withdrawn' | null (kayıt yok). */
	public static function status_of( $raw_email ) {
		global $wpdb;
		$email = self::normalize_email( $raw_email );
		if ( ! $email || self::SCHEMA_VERSION !== get_option( 'vst_contacts_schema' ) ) { return null; }
		$s = $wpdb->get_var( $wpdb->prepare( 'SELECT status FROM ' . self::table() . ' WHERE email_hash = %s', hash( 'sha256', $email ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return $s ? ( 'subscribed' === $s ? 'subscribed' : 'withdrawn' ) : null;
	}

	/** İzinli kişiler (panel listesi). */
	public static function list_subscribed( $page, $per ) {
		global $wpdb;
		if ( self::SCHEMA_VERSION !== get_option( 'vst_contacts_schema' ) ) { return array( 'total' => 0, 'rows' => array() ); }
		$t     = self::table();
		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM $t WHERE status = 'subscribed'" ); // phpcs:ignore WordPress.DB
		$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT email, source, consented_at FROM $t WHERE status = 'subscribed' ORDER BY id DESC LIMIT %d OFFSET %d", $per, ( $page - 1 ) * $per ) ); // phpcs:ignore WordPress.DB
		$out   = array();
		foreach ( (array) $rows as $r ) {
			$u     = get_user_by( 'email', $r->email );
			$out[] = array( 'email' => $r->email, 'source' => $r->source, 'consented_at' => mysql2date( 'c', $r->consented_at, false ), 'name' => $u ? trim( $u->first_name . ' ' . $u->last_name ) ?: $u->display_name : null );
		}
		return array( 'total' => $total, 'rows' => $out );
	}

	/** CSV hücreleri Excel formül enjeksiyonuna karşı metin olarak dışa aktarılır. */
	public static function csv_cell( $value ) {
		$value = (string) $value;
		return preg_match( '/^[\x00-\x20]*[=+@\-]|^[\t\r\n]/u', $value ) ? "'" . $value : $value;
	}

	private static function token( $row ) {
		return hash_hmac( 'sha256', get_current_blog_id() . '|' . $row->id . '|' . $row->email . '|' . $row->consented_at, wp_salt( 'auth' ) );
	}

	public static function unsubscribe_url( $row ) {
		return add_query_arg( array( 'action' => 'vst_newsletter_unsubscribe', 'id' => (int) $row->id, 'token' => self::token( $row ) ), admin_url( 'admin-post.php' ) );
	}

	/** GET yalnız onay formu gösterir; link tarayıcıları izni geri çekmez. */
	public static function unsubscribe() {
		global $wpdb;
		$data = 'POST' === ( $_SERVER['REQUEST_METHOD'] ?? '' ) ? $_POST : $_GET;
		$id = absint( self::field( $data, 'id' ) );
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE id=%d', $id ) );
		if ( ! $row || ! hash_equals( self::token( $row ), self::field( $data, 'token' ) ) ) { wp_die( 'Geçersiz abonelik bağlantısı.', '', array( 'response' => 404 ) ); }
		nocache_headers();
		header( 'Referrer-Policy: no-referrer' );
		if ( 'POST' === ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) {
			if ( ! wp_verify_nonce( self::field( $_POST, 'vst_nonce' ), 'vst_unsubscribe_' . $id ) ) { wp_die( 'Sayfayı yenileyip tekrar deneyin.', '', array( 'response' => 403 ) ); }
			$result = $wpdb->update( self::table(), array( 'status' => 'unsubscribed', 'withdrawn_at' => current_time( 'mysql', true ) ), array( 'id' => $id, 'status' => 'subscribed' ) );
			if ( false === $result ) { wp_die( 'İşlem tamamlanamadı. Tekrar deneyin.', '', array( 'response' => 503 ) ); }
			wp_die( 'Bu mağazadaki bülten izniniz geri çekildi.', 'Abonelikten ayrıl', array( 'response' => 200 ) );
		}
		$html = '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="vst_newsletter_unsubscribe"><input type="hidden" name="id" value="' . $id . '"><input type="hidden" name="token" value="' . esc_attr( self::token( $row ) ) . '">' . wp_nonce_field( 'vst_unsubscribe_' . $id, 'vst_nonce', false, false ) . '<p>Bülten izninizi geri çekmek istiyor musunuz?</p><button type="submit">Abonelikten ayrıl</button></form>';
		wp_die( $html, 'Abonelikten ayrıl', array( 'response' => 200 ) );
	}

	private static function authorize( $nonce ) {
		if ( ! current_user_can( 'manage_options' ) ) { wp_die( 'Bu işlem için yetkiniz yok.', '', array( 'response' => 403 ) ); }
		check_admin_referer( $nonce );
	}

	public static function update() {
		global $wpdb;
		self::require_post();
		$id = absint( self::field( $_POST, 'id' ) );
		self::authorize( 'vst_contacts_update_' . $id );
		$operation = self::field( $_POST, 'operation' );
		if ( 'delete' === $operation ) {
			$result = $wpdb->delete( self::table(), array( 'id' => $id ), array( '%d' ) );
		} elseif ( 'withdraw' === $operation ) {
			$result = $wpdb->update( self::table(), array( 'status' => 'unsubscribed', 'withdrawn_at' => current_time( 'mysql', true ) ), array( 'id' => $id, 'status' => 'subscribed' ) );
		} else { wp_die( 'Geçersiz işlem.', '', array( 'response' => 400 ) ); }
		if ( false === $result ) { wp_die( 'İşlem kaydedilemedi.', '', array( 'response' => 503 ) ); }
		wp_safe_redirect( admin_url( 'admin.php?page=' . self::SLUG ) ); exit;
	}

	/** İzinli kayıtlar 500'lük anahtar sayfalaması ile; eşzamanlı yeni kayıtlar sonraki aktarıma kalır. */
	public static function export() {
		global $wpdb;
		self::require_post();
		self::authorize( 'vst_contacts_export' );
		nocache_headers();
		header( 'Content-Type: text/csv; charset=UTF-8' );
		header( 'Content-Disposition: attachment; filename="velocity-pazarlama-kisileri.csv"' );
		header( 'X-Content-Type-Options: nosniff' );
		$out = fopen( 'php://output', 'w' );
		fwrite( $out, "\xEF\xBB\xBF" );
		fputcsv( $out, array( 'email', 'status', 'source', 'consented_at_utc', 'consent_version', 'consent_text', 'unsubscribe_url' ), ',', '"', '' );
		$last = 0;
		$max = (int) $wpdb->get_var( 'SELECT MAX(id) FROM ' . self::table() );
		do {
			$rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM " . self::table() . " WHERE status='subscribed' AND id>%d AND id<=%d ORDER BY id ASC LIMIT 500", $last, $max ) );
			foreach ( $rows as $row ) {
				fputcsv( $out, array_map( array( __CLASS__, 'csv_cell' ), array( $row->email, $row->status, $row->source, $row->consented_at, $row->consent_version, $row->consent_text, self::unsubscribe_url( $row ) ) ), ',', '"', '' );
				$last = (int) $row->id;
			}
		} while ( count( $rows ) === 500 );
		fclose( $out ); exit;
	}

	public static function render() {
		global $wpdb;
		if ( ! current_user_can( 'manage_options' ) ) { return; }
		$search = sanitize_text_field( self::field( $_GET, 's' ) );
		$status = self::field( $_GET, 'status' );
		$order_by = self::field( $_GET, 'orderby' );
		$order_by = in_array( $order_by, array( 'email', 'consented_at', 'status' ), true ) ? $order_by : 'consented_at';
		$order = 'asc' === self::field( $_GET, 'order' ) ? 'ASC' : 'DESC';
		$page = max( 1, absint( self::field( $_GET, 'paged' ) ) );
		$where = ' WHERE 1=1';
		if ( $search ) { $where .= $wpdb->prepare( ' AND email LIKE %s', '%' . $wpdb->esc_like( $search ) . '%' ); }
		if ( in_array( $status, array( 'subscribed', 'unsubscribed' ), true ) ) { $where .= $wpdb->prepare( ' AND status=%s', $status ); }
		$total = (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . self::table() . $where );
		$pages = max( 1, (int) ceil( $total / 30 ) );
		$page = min( $page, $pages );
		$rows = $wpdb->get_results( 'SELECT * FROM ' . self::table() . $where . " ORDER BY $order_by $order, id DESC LIMIT 30 OFFSET " . ( ( $page - 1 ) * 30 ) );
		$base = admin_url( 'admin.php?page=' . self::SLUG ); ?>
		<div class="wrap"><h1>Pazarlama Kişileri</h1>
		<p><code>[velocity_newsletter]</code> kısa kodunu bir sayfaya ekleyin. Yalnız açık izin veren ziyaretçiler kaydedilir; sipariş e-postaları otomatik eklenmez. Bu modül e-posta göndermez ve adres sahipliğini doğrulamaz (tek aşamalı izin).</p>
		<p>CSV yalnız izinli kayıtları içerir. İleti platformunuzda abonelikten ayrılma ve engelleme listelerini ayrıca uygulayın. Silme işlemi izin geçmişini de kaldırır; adres daha sonra yeniden kaydolabilir.</p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"><input type="hidden" name="action" value="vst_contacts_export"><?php wp_nonce_field( 'vst_contacts_export' ); ?><p><button class="button" type="submit">Tüm izinli kişileri CSV indir</button></p></form>
		<form method="get"><input type="hidden" name="page" value="<?php echo esc_attr( self::SLUG ); ?>"><label>E-posta ara <input name="s" type="search" value="<?php echo esc_attr( $search ); ?>"></label>
		<label>Durum <select name="status"><option value="">Tümü</option><option value="subscribed" <?php selected( $status, 'subscribed' ); ?>>İzinli</option><option value="unsubscribed" <?php selected( $status, 'unsubscribed' ); ?>>İzin geri çekildi</option></select></label> <button class="button" type="submit">Filtrele</button></form>
		<p><?php echo esc_html( $total ); ?> kayıt · Tarihler UTC</p>
		<table class="widefat striped"><thead><tr>
		<?php foreach ( array( 'email' => 'E-posta', 'status' => 'Durum', 'consented_at' => 'İzin tarihi' ) as $key => $label ) : ?><th scope="col"><a href="<?php echo esc_url( add_query_arg( array( 's' => $search, 'status' => $status, 'orderby' => $key, 'order' => $key === $order_by && 'ASC' === $order ? 'desc' : 'asc' ), $base ) ); ?>"><?php echo esc_html( $label ); ?></a></th><?php endforeach; ?>
		<th scope="col">Kaynak / İzin kanıtı</th><th scope="col">İşlemler</th></tr></thead><tbody>
		<?php if ( ! $rows ) : ?><tr><td colspan="5">Kayıt bulunamadı.</td></tr><?php endif; ?>
		<?php foreach ( $rows as $row ) : ?><tr><td><?php echo esc_html( $row->email ); ?></td><td><?php echo 'subscribed' === $row->status ? 'İzinli' : 'İzin geri çekildi'; ?><?php if ( $row->withdrawn_at ) { echo '<br>' . esc_html( $row->withdrawn_at ); } ?></td><td><?php echo esc_html( $row->consented_at ); ?></td><td><details><summary><?php echo esc_html( $row->source . ' / ' . $row->consent_version ); ?></summary><?php echo esc_html( $row->consent_text ); ?></details></td><td>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"><input type="hidden" name="action" value="vst_contacts_update"><input type="hidden" name="id" value="<?php echo (int) $row->id; ?>"><?php wp_nonce_field( 'vst_contacts_update_' . $row->id ); ?>
		<?php if ( 'subscribed' === $row->status ) : ?><button type="submit" class="button" name="operation" value="withdraw">İzni geri çek</button><?php endif; ?> <button type="submit" class="button" name="operation" value="delete" onclick="return confirm('E-posta ve izin geçmişi kalıcı olarak silinsin mi?')">Kalıcı sil</button></form>
		</td></tr><?php endforeach; ?></tbody></table>
		<p><?php echo wp_kses_post( paginate_links( array( 'base' => add_query_arg( array( 'paged' => '%#%', 's' => $search, 'status' => $status, 'orderby' => $order_by, 'order' => strtolower( $order ) ), $base ), 'format' => '', 'current' => $page, 'total' => $pages, 'prev_text' => 'Önceki', 'next_text' => 'Sonraki' ) ) ); ?></p></div>
		<?php
	}
}
