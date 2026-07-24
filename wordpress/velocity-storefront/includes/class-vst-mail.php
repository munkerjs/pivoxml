<?php
/**
 * Velocity Storefront — SMTP e-posta geçidi.
 *
 * WordPress varsayılan wp_mail() PHP mail() kullanır; çoğu VPS/paylaşımlı hostta e-posta gitmez veya spam'e
 * düşer (WooCommerce sipariş/üyelik mailleri + iletişim formu). Bu sınıf SMTP gönderimi sağlar: SaaS tarafından
 * `POST /velocity/v1/smtp` ile `vst_smtp` opsiyonu yazılır; her gönderimde `phpmailer_init` bu ayarları
 * PHPMailer'a uygular. Böylece TÜM wp_mail çağrıları (WC + Elementor iletişim formu) otomatik SMTP'den gider.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Mail
 */
class VST_Mail {

	const OPT = 'vst_smtp';

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
		add_action( 'phpmailer_init', array( $this, 'apply_smtp' ) );
		add_filter( 'wp_mail_from', array( $this, 'from_email' ) );
		add_filter( 'wp_mail_from_name', array( $this, 'from_name' ) );
	}

	public function perm() {
		return current_user_can( 'manage_options' );
	}

	/** @return array Kayıtlı SMTP ayarı (yoksa boş dizi). */
	private function cfg() {
		$c = get_option( self::OPT );
		return is_array( $c ) ? $c : array();
	}

	public function routes() {
		$args = array( 'permission_callback' => array( $this, 'perm' ) );
		register_rest_route( VST_REST_NS, '/smtp', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'save' ) ) ),
			array_merge( $args, array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'read' ) ) ),
		) );
		register_rest_route( VST_REST_NS, '/smtp/test', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'test' ) ) ),
		) );
	}

	/**
	 * Ayarı yaz. Body: {enabled, host, port, secure(ssl|tls|none), auth, user, pass, from_email, from_name}.
	 * Şifre BOŞ gelirse mevcut şifre KORUNUR (UI şifreyi geri göndermek zorunda kalmasın).
	 */
	public function save( WP_REST_Request $r ) {
		$prev   = $this->cfg();
		$secure = strtolower( (string) $r->get_param( 'secure' ) );
		$secure = in_array( $secure, array( 'ssl', 'tls', 'none' ), true ) ? $secure : 'tls';
		$pass   = $r->get_param( 'pass' );
		$pass   = ( null === $pass || '' === $pass ) ? ( isset( $prev['pass'] ) ? $prev['pass'] : '' ) : (string) $pass;
		$cfg    = array(
			'enabled'    => (bool) $r->get_param( 'enabled' ),
			'host'       => sanitize_text_field( (string) $r->get_param( 'host' ) ),
			'port'       => (int) ( $r->get_param( 'port' ) ? $r->get_param( 'port' ) : 587 ),
			'secure'     => $secure,
			'auth'       => null === $r->get_param( 'auth' ) ? true : (bool) $r->get_param( 'auth' ),
			'user'       => sanitize_text_field( (string) $r->get_param( 'user' ) ),
			'pass'       => $pass,
			'from_email' => sanitize_email( (string) $r->get_param( 'from_email' ) ),
			'from_name'  => sanitize_text_field( (string) $r->get_param( 'from_name' ) ),
		);
		update_option( self::OPT, $cfg );
		return rest_ensure_response( array( 'ok' => true, 'enabled' => $cfg['enabled'], 'host' => $cfg['host'] ) );
	}

	/** Ayarı oku — ŞİFRE GÖNDERİLMEZ (yalnız var/yok bilgisi). */
	public function read() {
		$c = $this->cfg();
		return rest_ensure_response( array(
			'ok'         => true,
			'enabled'    => ! empty( $c['enabled'] ),
			'host'       => isset( $c['host'] ) ? $c['host'] : '',
			'port'       => isset( $c['port'] ) ? (int) $c['port'] : 587,
			'secure'     => isset( $c['secure'] ) ? $c['secure'] : 'tls',
			'auth'       => isset( $c['auth'] ) ? (bool) $c['auth'] : true,
			'user'       => isset( $c['user'] ) ? $c['user'] : '',
			'has_pass'   => ! empty( $c['pass'] ),
			'from_email' => isset( $c['from_email'] ) ? $c['from_email'] : '',
			'from_name'  => isset( $c['from_name'] ) ? $c['from_name'] : '',
		) );
	}

	/** Test e-postası gönder. Body: {to}. */
	public function test( WP_REST_Request $r ) {
		$to = sanitize_email( (string) $r->get_param( 'to' ) );
		if ( ! is_email( $to ) ) {
			return new WP_Error( 'vst_bad_email', 'Geçerli bir e-posta girin', array( 'status' => 400 ) );
		}
		$ok  = wp_mail( $to, 'Velocity SMTP Testi', "Bu bir test e-postasıdır.\n\nSMTP ayarlarınız çalışıyor." );
		return rest_ensure_response( array( 'ok' => (bool) $ok ) );
	}

	/** phpmailer_init: SMTP ayarlarını PHPMailer'a uygular (etkin + host varsa). */
	public function apply_smtp( $phpmailer ) {
		$c = $this->cfg();
		if ( empty( $c['enabled'] ) || empty( $c['host'] ) ) {
			return;
		}
		$phpmailer->isSMTP();
		$phpmailer->Host        = $c['host'];
		$phpmailer->Port        = (int) ( ! empty( $c['port'] ) ? $c['port'] : 587 );
		$secure                 = isset( $c['secure'] ) ? $c['secure'] : 'tls';
		$phpmailer->SMTPSecure  = ( 'none' === $secure ) ? '' : $secure; // 'ssl' | 'tls' | ''
		$phpmailer->SMTPAutoTLS = ( 'none' !== $secure );
		$auth                   = ! isset( $c['auth'] ) || $c['auth'];
		$phpmailer->SMTPAuth    = (bool) $auth;
		if ( $auth ) {
			$phpmailer->Username = isset( $c['user'] ) ? $c['user'] : '';
			$phpmailer->Password = isset( $c['pass'] ) ? $c['pass'] : '';
		}
	}

	public function from_email( $email ) {
		$c = $this->cfg();
		return ( ! empty( $c['enabled'] ) && ! empty( $c['from_email'] ) && is_email( $c['from_email'] ) ) ? $c['from_email'] : $email;
	}

	public function from_name( $name ) {
		$c = $this->cfg();
		return ( ! empty( $c['enabled'] ) && ! empty( $c['from_name'] ) ) ? $c['from_name'] : $name;
	}
}
