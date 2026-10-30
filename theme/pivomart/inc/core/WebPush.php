<?php
/**
 * Web Push (tarayıcı bildirimleri) — saf, bağımlılıksız, birim testli.
 *  - VAPID anahtarları (P-256) ve ES256 JWT (RFC 8292)
 *  - İleti şifreleme aes128gcm (RFC 8291 + RFC 8188), RFC 8291 Ek A örneğiyle doğrulanır
 *  - Gönderim yalnız bilinen push servislerine (SSRF koruması)
 *
 * @package Pivomart
 */

namespace Pivomart;

final class WebPush {

	private const SPKI_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d030107034200';
	private const HOSTS       = '/(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/i';

	public static function b64e( string $s ): string {
		return rtrim( strtr( base64_encode( $s ), '+/', '-_' ), '=' );
	}

	public static function b64d( string $s ): string {
		return (string) base64_decode( strtr( $s, '-_', '+/' ) . str_repeat( '=', ( 4 - strlen( $s ) % 4 ) % 4 ) );
	}

	/** Yeni VAPID anahtar çifti: public = 65 baytlık nokta (base64url), private = PEM. */
	public static function keys(): array {
		$k = openssl_pkey_new( array( 'private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1' ) );
		openssl_pkey_export( $k, $pem );
		$d = openssl_pkey_get_details( $k );
		return array(
			'public'  => self::b64e( self::point( $d ) ),
			'private' => (string) $pem,
		);
	}

	/** Ham özel (32 bayt) + açık (65 bayt) anahtardan PEM (testler ve içe aktarma için). */
	public static function pem_from_raw( string $priv, string $pub ): string {
		$der = hex2bin( '30770201010420' ) . $priv . hex2bin( 'a00a06082a8648ce3d030107a144034200' ) . $pub;
		return "-----BEGIN EC PRIVATE KEY-----\n" . chunk_split( base64_encode( $der ), 64, "\n" ) . "-----END EC PRIVATE KEY-----\n";
	}

	/** 65 baytlık açık noktadan PEM. */
	public static function public_pem( string $pub ): string {
		return "-----BEGIN PUBLIC KEY-----\n" . chunk_split( base64_encode( hex2bin( self::SPKI_PREFIX ) . $pub ), 64, "\n" ) . "-----END PUBLIC KEY-----\n";
	}

	private static function point( array $details ): string {
		$pad = static fn( string $v ): string => str_pad( $v, 32, "\0", STR_PAD_LEFT );
		return "\x04" . $pad( $details['ec']['x'] ) . $pad( $details['ec']['y'] );
	}

	/** VAPID JWT (ES256): aud = uç noktanın kökeni, 12 saat geçerli. */
	public static function jwt( string $endpoint, string $subject, string $private_pem, int $now ): string {
		$p      = parse_url( $endpoint );
		$head   = self::b64e( (string) json_encode( array( 'typ' => 'JWT', 'alg' => 'ES256' ) ) );
		$claims = self::b64e( (string) json_encode( array( 'aud' => $p['scheme'] . '://' . $p['host'], 'exp' => $now + 12 * 3600, 'sub' => $subject ), JSON_UNESCAPED_SLASHES ) );
		openssl_sign( $head . '.' . $claims, $der, $private_pem, OPENSSL_ALGO_SHA256 );
		return $head . '.' . $claims . '.' . self::b64e( self::der_to_raw( (string) $der ) );
	}

	/** DER ECDSA imzası → 64 bayt r||s. */
	public static function der_to_raw( string $der ): string {
		$o    = 2;
		$out  = '';
		for ( $i = 0; $i < 2; $i++ ) {
			$len  = ord( $der[ $o + 1 ] );
			$int  = substr( $der, $o + 2, $len );
			$out .= str_pad( ltrim( $int, "\0" ), 32, "\0", STR_PAD_LEFT );
			$o   += 2 + $len;
		}
		return $out;
	}

	/** 64 bayt r||s → DER (doğrulama için). */
	public static function raw_to_der( string $raw ): string {
		$int = static function ( string $v ): string {
			$v = ltrim( $v, "\0" );
			if ( '' === $v || ord( $v[0] ) > 0x7f ) {
				$v = "\0" . $v;
			}
			return "\x02" . chr( strlen( $v ) ) . $v;
		};
		$seq = $int( substr( $raw, 0, 32 ) ) . $int( substr( $raw, 32, 32 ) );
		return "\x30" . chr( strlen( $seq ) ) . $seq;
	}

	/**
	 * İletiyi tarayıcının anahtarıyla şifreler (aes128gcm, tek kayıt).
	 *
	 * @param string      $payload  Düz metin (JSON).
	 * @param string      $ua_pub   Abonelik p256dh (base64url).
	 * @param string      $auth     Abonelik auth (base64url).
	 * @param string      $as_pem   Sunucu tek kullanımlık özel anahtarı (PEM).
	 * @param string      $as_pub   Sunucu tek kullanımlık açık anahtarı (65 bayt).
	 * @param string|null $salt     16 bayt (testte sabit; normalde rastgele).
	 */
	public static function encrypt( string $payload, string $ua_pub, string $auth, string $as_pem, string $as_pub, ?string $salt = null ): string {
		$ua     = self::b64d( $ua_pub );
		$salt   = $salt ?? random_bytes( 16 );
		$secret = openssl_pkey_derive( openssl_pkey_get_public( self::public_pem( $ua ) ), openssl_pkey_get_private( $as_pem ) );
		$ikm    = hash_hkdf( 'sha256', (string) $secret, 32, "WebPush: info\0" . $ua . $as_pub, self::b64d( $auth ) );
		$cek    = hash_hkdf( 'sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt );
		$nonce  = hash_hkdf( 'sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt );
		$tag    = '';
		$ct     = openssl_encrypt( $payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16 );
		return $salt . pack( 'N', 4096 ) . chr( strlen( $as_pub ) ) . $as_pub . $ct . $tag;
	}

	/** Gönderime hazır istek: şifreli gövde + başlıklar (VAPID). */
	public static function request( array $sub, string $payload, array $vapid, int $ttl = 86400 ): array {
		$eph = self::keys();
		$pub = self::b64d( $eph['public'] );
		return array(
			'url'     => $sub['endpoint'],
			'headers' => array(
				'Authorization'    => 'vapid t=' . self::jwt( $sub['endpoint'], $vapid['subject'], $vapid['private'], time() ) . ', k=' . $vapid['public'],
				'Content-Encoding' => 'aes128gcm',
				'Content-Type'     => 'application/octet-stream',
				'TTL'              => (string) $ttl,
				'Urgency'          => 'normal',
			),
			'body'    => self::encrypt( $payload, $sub['p256dh'], $sub['auth'], $eph['private'], $pub ),
		);
	}

	/** Yalnız bilinen push servislerine https ile gönderilir. */
	public static function allowed_endpoint( string $url ): bool {
		$p = parse_url( $url );
		return is_array( $p ) && 'https' === strtolower( $p['scheme'] ?? '' ) && empty( $p['port'] ) && (bool) preg_match( self::HOSTS, (string) ( $p['host'] ?? '' ) );
	}
}
