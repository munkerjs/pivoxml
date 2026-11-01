<?php
/**
 * Google ile giriş (OAuth 2.0, sunucu tarafı yetki kodu akışı; harici kütüphane yok).
 *
 *  - Ayarlar: Pivomart → Giriş ve üyelik (account.google_on / google_client_id / google_secret).
 *  - Dönüş adresi Woodmart'ınkiyle aynı: {Hesabım}/google/oauth2callback → Woodmart'tan geçen sitede Google Cloud'da
 *    yönlendirme adresini değiştirmek gerekmez.
 *  - Aynı adres başlatır (kod yoksa) ve dönüşü işler (kod varsa). İstek sahteciliğine karşı "state" hem çerezde hem
 *    sunucuda (10 dk) tutulur ve eşleşmelidir.
 *  - Hesap eşleştirme: önce Google kimliği (pm_google_sub), sonra doğrulanmış e-posta. Yönetici/personel hesapları
 *    (edit_posts) Google ile giremez — e-postası ele geçirilmiş bir Google hesabı yönetim paneline kapı olmasın.
 *  - Yeni ziyaretçi: üyelik açıksa müşteri hesabı açılır (rastgele şifre; isterse "Şifremi unuttum" ile belirler).
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** Ayar açık ve anahtarlar girilmiş mi. */
function pm_google_on(): bool {
	return (bool) Settings::get( 'account.google_on', false ) && '' !== trim( (string) Settings::get( 'account.google_client_id', '' ) ) && '' !== trim( (string) Settings::get( 'account.google_secret', '' ) );
}

/** Google Cloud'a girilecek yetkili yönlendirme adresi. */
function pm_google_redirect_uri(): string {
	$acc = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : home_url( '/' );
	return untrailingslashit( $acc ) . '/google/oauth2callback';
}

/** Giriş düğmesinin adresi (dönülecek sayfa ile). */
function pm_google_start_url( string $redirect = '' ): string {
	return add_query_arg( array_filter( array( 'r' => $redirect ? rawurlencode( $redirect ) : '' ) ), pm_google_redirect_uri() );
}

/** "Google ile devam et" düğmesi (+ yeni üyede sözleşme notu). */
function pm_google_button( string $redirect = '', bool $register = false ): string {
	if ( ! pm_google_on() || '' === pm_txt( 'acc_google' ) ) {
		return '';
	}
	$g    = '<svg class="pm-gbtn__g" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
	$html = '<a class="pm-btn pm-btn--block pm-gbtn" href="' . esc_url( pm_google_start_url( $redirect ) ) . '" rel="nofollow">' . $g . '<span>' . esc_html( pm_txt( 'acc_google' ) ) . '</span></a>';
	if ( $register && function_exists( 'pm_account_page_link' ) ) {
		$terms = pm_account_page_link( 'terms_page', pm_txt( 'acc_terms_link' ) );
		$note  = $terms ? pm_txt_html( 'acc_google_terms', array( 'sozlesme' => wp_kses_post( $terms ) ) ) : '';
		$html .= '' !== $note ? '<p class="pm-auth__note pm-gbtn__note">' . $note . '</p>' : '';
	}
	$or = pm_txt( 'acc_or' );
	return '<div class="pm-gbox">' . $html . ( '' !== $or ? '<p class="pm-gbox__or"><span>' . esc_html( $or ) . '</span></p>' : '' ) . '</div>';
}

/** Hata ile Hesabım'a dön (mesaj formda gösterilir; oturum gerektirmez). */
function pm_google_fail( string $code ): void {
	wp_safe_redirect( add_query_arg( 'pm_g', $code, wc_get_page_permalink( 'myaccount' ) ) );
	exit;
}

/** Formun üstündeki hata mesajı (yalnız bilinen kodlar). */
function pm_google_error_html(): string {
	$code = isset( $_GET['pm_g'] ) ? sanitize_key( wp_unslash( $_GET['pm_g'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$map  = array(
		'err'   => 'acc_google_err',
		'staff' => 'acc_google_staff',
		'noreg' => 'acc_google_noreg',
	);
	return isset( $map[ $code ] ) && '' !== pm_txt( $map[ $code ] ) ? '<div class="woocommerce-error pm-gbox__err" role="alert">' . esc_html( pm_txt( $map[ $code ] ) ) . '</div>' : '';
}

add_action(
	'init',
	static function () {
		if ( ! function_exists( 'wc_get_page_permalink' ) || is_admin() || wp_doing_ajax() ) {
			return;
		}
		$path = untrailingslashit( (string) wp_parse_url( (string) ( $_SERVER['REQUEST_URI'] ?? '' ), PHP_URL_PATH ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		if ( '' === $path || untrailingslashit( (string) wp_parse_url( pm_google_redirect_uri(), PHP_URL_PATH ) ) !== $path ) {
			return;
		}
		nocache_headers();
		do_action( 'litespeed_control_set_nocache', 'pivomart google login' );
		$acc = wc_get_page_permalink( 'myaccount' );
		if ( ! pm_google_on() ) {
			wp_safe_redirect( $acc );
			exit;
		}
		if ( is_user_logged_in() ) {
			wp_safe_redirect( $acc );
			exit;
		}
		// phpcs:disable WordPress.Security.NonceVerification -- OAuth "state" ile doğrulanır.
		if ( isset( $_GET['error'] ) ) {
			wp_safe_redirect( $acc ); // Kullanıcı Google ekranında vazgeçti.
			exit;
		}
		if ( empty( $_GET['code'] ) ) {
			pm_google_begin( isset( $_GET['r'] ) ? (string) wp_unslash( $_GET['r'] ) : '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- wp_validate_redirect ile.
		}
		pm_google_finish( sanitize_text_field( wp_unslash( $_GET['code'] ) ), sanitize_text_field( wp_unslash( $_GET['state'] ?? '' ) ) );
		// phpcs:enable
	},
	20
);

/** Google'a yönlendir. */
function pm_google_begin( string $redirect ): void {
	$state = wp_generate_password( 32, false );
	set_transient( 'pm_g_' . md5( $state ), array( 'r' => wp_validate_redirect( esc_url_raw( $redirect ), '' ) ), 10 * MINUTE_IN_SECONDS );
	setcookie(
		'pm_g_state',
		$state,
		array(
			'expires'  => time() + 10 * MINUTE_IN_SECONDS,
			'path'     => COOKIEPATH ? COOKIEPATH : '/',
			'secure'   => is_ssl(),
			'httponly' => true,
			'samesite' => 'Lax', // Google'dan dönüş üst düzey GET → çerez gelir.
		)
	);
	$url = add_query_arg(
		array(
			'client_id'     => rawurlencode( trim( (string) Settings::get( 'account.google_client_id', '' ) ) ),
			'redirect_uri'  => rawurlencode( pm_google_redirect_uri() ),
			'response_type' => 'code',
			'scope'         => rawurlencode( 'openid email profile' ),
			'state'         => $state,
			'prompt'        => 'select_account',
		),
		'https://accounts.google.com/o/oauth2/v2/auth'
	);
	wp_redirect( $url ); // phpcs:ignore WordPress.Security.SafeRedirect -- sabit Google adresi.
	exit;
}

/** Dönüş: kodu doğrula, hesabı bul/aç, oturum aç. */
function pm_google_finish( string $code, string $state ): void {
	$cookie = isset( $_COOKIE['pm_g_state'] ) ? sanitize_text_field( wp_unslash( $_COOKIE['pm_g_state'] ) ) : '';
	setcookie( 'pm_g_state', '', time() - 3600, COOKIEPATH ? COOKIEPATH : '/' );
	$key  = 'pm_g_' . md5( $state );
	$data = get_transient( $key );
	delete_transient( $key );
	if ( '' === $state || '' === $code || ! hash_equals( $cookie, $state ) || ! is_array( $data ) ) {
		pm_google_fail( 'err' );
	}
	$client = trim( (string) Settings::get( 'account.google_client_id', '' ) );
	$res    = wp_remote_post(
		'https://oauth2.googleapis.com/token',
		array(
			'timeout' => 15,
			'body'    => array(
				'code'          => $code,
				'client_id'     => $client,
				'client_secret' => trim( (string) Settings::get( 'account.google_secret', '' ) ),
				'redirect_uri'  => pm_google_redirect_uri(),
				'grant_type'    => 'authorization_code',
			),
		)
	);
	$body   = is_wp_error( $res ) ? array() : json_decode( (string) wp_remote_retrieve_body( $res ), true );
	$claims = pm_google_claims( is_array( $body ) ? (string) ( $body['id_token'] ?? '' ) : '', $client );
	if ( ! $claims ) {
		pm_google_fail( 'err' );
	}
	$email = strtolower( sanitize_email( (string) $claims['email'] ) );
	$sub   = preg_replace( '/[^0-9]/', '', (string) $claims['sub'] );
	$users = $sub ? get_users( array( 'meta_key' => 'pm_google_sub', 'meta_value' => $sub, 'number' => 1, 'fields' => 'ID' ) ) : array(); // phpcs:ignore WordPress.DB.SlowDBQuery
	$user  = $users ? get_user_by( 'id', (int) $users[0] ) : get_user_by( 'email', $email );
	if ( $user && user_can( $user, 'edit_posts' ) ) {
		pm_google_fail( 'staff' );
	}
	// E-postayla bulunan hesap başka bir Google kimliğine bağlıysa giriş yapılmaz (hesap ele geçirme önlemi).
	if ( $user && ! $users && $sub ) {
		$linked = (string) get_user_meta( $user->ID, 'pm_google_sub', true );
		if ( '' !== $linked && $linked !== $sub ) {
			pm_google_fail( 'err' );
		}
	}
	$created = false;
	if ( ! $user ) {
		if ( ! pm_registration_enabled() ) {
			pm_google_fail( 'noreg' );
		}
		$names = array(
			'first_name' => sanitize_text_field( (string) ( $claims['given_name'] ?? '' ) ),
			'last_name'  => sanitize_text_field( (string) ( $claims['family_name'] ?? '' ) ),
		);
		$id = wc_create_new_customer( $email, wc_create_new_customer_username( $email, $names ), wp_generate_password( 24, true, true ), $names );
		if ( is_wp_error( $id ) ) {
			pm_google_fail( 'err' );
		}
		$user    = get_user_by( 'id', (int) $id );
		$created = true;
	}
	if ( $sub && ! get_user_meta( $user->ID, 'pm_google_sub', true ) ) {
		update_user_meta( $user->ID, 'pm_google_sub', $sub );
	}
	wc_set_customer_auth_cookie( $user->ID );
	do_action( 'wp_login', $user->user_login, $user ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals -- çekirdek kancası.
	// Karşılama bildirimi (ana sayfada toast; önbellekli sayfada da çalışsın diye kısa ömürlü çerez, JS okur ve siler).
	setcookie( 'pm_flash', $created ? 'g_new' : 'g_in', array( 'expires' => time() + 120, 'path' => COOKIEPATH ? COOKIEPATH : '/', 'domain' => COOKIE_DOMAIN, 'secure' => is_ssl(), 'httponly' => false, 'samesite' => 'Lax' ) );
	// Ana sayfaya; giriş ödeme sayfasından başlatıldıysa alışveriş yarıda kalmasın diye ödemeye döner.
	$r = (string) ( $data['r'] ?? '' );
	wp_safe_redirect( '' !== $r && function_exists( 'wc_get_checkout_url' ) && 0 === strpos( $r, wc_get_checkout_url() ) ? $r : home_url( '/' ) );
	exit;
}

/**
 * Kimlik belirtecinin içeriği. Belirteç doğrudan Google'ın jeton adresinden TLS ile alındığı için imza yerine
 * alanlar denetlenir (Google'ın OpenID belgesindeki izinli yol): hedef kitle, yayıncı, süre, doğrulanmış e-posta.
 *
 * @return array<string,mixed>|null
 */
function pm_google_claims( string $jwt, string $client ): ?array {
	$parts = explode( '.', $jwt );
	if ( 3 !== count( $parts ) ) {
		return null;
	}
	$c = json_decode( (string) base64_decode( strtr( $parts[1], '-_', '+/' ) . str_repeat( '=', ( 4 - strlen( $parts[1] ) % 4 ) % 4 ) ), true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
	if ( ! is_array( $c ) || ( $c['aud'] ?? '' ) !== $client || ! in_array( $c['iss'] ?? '', array( 'accounts.google.com', 'https://accounts.google.com' ), true ) ) {
		return null;
	}
	if ( (int) ( $c['exp'] ?? 0 ) < time() || empty( $c['sub'] ) || ! is_email( (string) ( $c['email'] ?? '' ) ) || true !== filter_var( $c['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN ) ) {
		return null;
	}
	return $c;
}
