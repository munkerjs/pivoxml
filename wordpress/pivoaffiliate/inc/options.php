<?php
/**
 * Ayarların WordPress tarafı: `pa_settings` seçeneği (varsayılanlarla birleşik okunur) + kayıt.
 * Doğrulama inc/core/settings.php'de (tek merkez). Eklentinin `PUT /pivoaffiliate/settings` ucu pa_settings_update'i çağırır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

const PA_OPTION = 'pa_settings';

/** Birleşik ayarlar (istek boyunca önbellekli). */
function pa_settings( bool $fresh = false ): array {
	static $s = null;
	if ( null === $s || $fresh ) {
		$s = pa_settings_merge( pa_settings_defaults(), get_option( PA_OPTION, array() ) );
	}
	return $s;
}

/** Noktalı yolla ayar: pa_opt( 'home.layout' ). */
function pa_opt( string $path, $default = null ) {
	return pa_get_path( pa_settings(), $path, $default );
}

/**
 * Değerleri doğrulayıp kaydeder. Geçersiz değer varsa HİÇBİR şey yazılmaz.
 *
 * @param array<string,mixed> $values path → değer ("tokens.primary", "texts.pa_buy" …).
 * @return array{ok:true,saved:string[],ignored:string[]}|WP_Error
 */
function pa_settings_update( array $values ) {
	if ( ! $values ) {
		return new WP_Error( 'pa_empty', 'Kaydedilecek değer yok.', array( 'status' => 400 ) );
	}
	$stored = get_option( PA_OPTION, array() );
	list( $next, $saved, $invalid, $unknown ) = pa_settings_apply( is_array( $stored ) ? $stored : array(), $values, pa_text_keys() );
	if ( $invalid ) {
		return new WP_Error( 'pa_invalid', 'Geçersiz değer: ' . implode( ', ', $invalid ) . ' — hiçbir ayar kaydedilmedi.', array( 'status' => 400 ) );
	}
	if ( ! $saved ) {
		return new WP_Error( 'pa_unknown', 'Tanınan ayar yok: ' . implode( ', ', $unknown ), array( 'status' => 400 ) );
	}
	update_option( PA_OPTION, $next, true );
	pa_settings( true );
	pa_texts( true );
	do_action( 'pa_settings_saved', $saved );
	do_action( 'litespeed_purge_all' );
	return array( 'ok' => true, 'saved' => $saved, 'ignored' => $unknown );
}
