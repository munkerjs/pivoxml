<?php
use Pivomart\WebPush as W;

// RFC 8291 Ek A: resmi örnek (sunucu/tarayıcı anahtarları, auth, salt → beklenen şifreli gövde).
function test_webpush_rfc8291_vector() {
	$as_priv = W::b64d( 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' );
	$as_pub  = W::b64d( 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' );
	$ua_pub  = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
	$auth    = 'BTBZMqHH6r4Tts7J_aSIgg';
	$salt    = W::b64d( 'DGv6ra1nlYgDCS1FRnbzlw' );
	$body    = W::encrypt( 'When I grow up, I want to be a watermelon', $ua_pub, $auth, W::pem_from_raw( $as_priv, $as_pub ), $as_pub, $salt );
	t_eq( 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', W::b64e( $body ), 'RFC 8291 şifreli gövde' );
}

function test_webpush_keys_and_jwt() {
	$k = W::keys();
	t_eq( 65, strlen( W::b64d( $k['public'] ) ), 'açık anahtar 65 bayt (sıkıştırılmamış nokta)' );
	t_eq( "\x04", W::b64d( $k['public'] )[0], '0x04 önekli' );
	$jwt   = W::jwt( 'https://fcm.googleapis.com/fcm/send/abc', 'mailto:info@ornek.com', $k['private'], 1793350000 );
	$parts = explode( '.', $jwt );
	t_eq( 3, count( $parts ), 'JWT üç parça' );
	$claims = json_decode( W::b64d( $parts[1] ), true );
	t_eq( 'https://fcm.googleapis.com', $claims['aud'], 'aud = uç noktanın kökeni' );
	t_eq( 1793350000 + 12 * 3600, $claims['exp'], 'exp 12 saat' );
	t_eq( 64, strlen( W::b64d( $parts[2] ) ), 'ES256 imzası 64 bayt (r||s)' );
	$der = W::raw_to_der( W::b64d( $parts[2] ) );
	t_eq( 1, openssl_verify( $parts[0] . '.' . $parts[1], $der, W::public_pem( W::b64d( $k['public'] ) ), OPENSSL_ALGO_SHA256 ), 'imza açık anahtarla doğrulanır' );
}

function test_webpush_endpoint_allowlist() {
	t_true( W::allowed_endpoint( 'https://fcm.googleapis.com/fcm/send/xyz' ), 'Chrome' );
	t_true( W::allowed_endpoint( 'https://updates.push.services.mozilla.com/wpush/v2/x' ), 'Firefox' );
	t_true( W::allowed_endpoint( 'https://web.push.apple.com/QAbc' ), 'Safari' );
	t_true( W::allowed_endpoint( 'https://wns2-db5p.notify.windows.com/w/?token=x' ), 'Edge (Windows)' );
	t_eq( false, W::allowed_endpoint( 'http://fcm.googleapis.com/x' ), 'https şart' );
	t_eq( false, W::allowed_endpoint( 'https://169.254.169.254/latest' ), 'iç adres (SSRF) reddedilir' );
	t_eq( false, W::allowed_endpoint( 'https://evil.com/fcm.googleapis.com' ), 'bilinmeyen alan adı' );
}
