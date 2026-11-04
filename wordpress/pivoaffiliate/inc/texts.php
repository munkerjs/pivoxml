<?php
/**
 * Sitede görünen metinler: pa_t( 'anahtar', [ 'yer_tutucu' => değer ] ). Çözüm: yönetici geçersiz kılması (texts.*) →
 * seçili dil paketi → İngilizce paket. Dil `lang` ayarı (auto = WordPress dili). Koda metin gömülmez.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Etkin tema dili (iki harf). */
function pa_lang(): string {
	return pa_lang_code( (string) pa_opt( 'lang', 'auto' ), (string) get_locale() );
}

/** Tüm metinler (istek boyunca önbellekli). */
function pa_texts( bool $fresh = false ): array {
	static $t = null;
	if ( null === $t || $fresh ) {
		$en = pa_lang_pack( 'en' );
		$t  = pa_texts_resolve( pa_lang_pack( pa_lang() ), $en, (array) pa_opt( 'texts', array() ) );
	}
	return $t;
}

/** Metin (yer tutucular doldurulmuş, KAÇIŞSIZ — çıktıda esc_html/esc_attr kullanın). */
function pa_t( string $key, array $vars = array() ): string {
	$t = pa_texts()[ $key ] ?? '';
	return $vars || str_contains( $t, '{' ) ? pa_fill( $t, $vars ) : $t;
}

/** Ürün platformlu metin ("{platform_dan} satın al" → "Etsy'den satın al"). */
function pa_tp( string $key, array $platform, array $vars = array() ): string {
	return pa_t( $key, $vars + pa_platform_vars( $platform ) );
}

/** Geçersiz kılmasız varsayılan metinler (panel "Metinler" bölümünün yer tutucuları). */
function pa_texts_defaults(): array {
	return pa_texts_resolve( pa_lang_pack( pa_lang() ), pa_lang_pack( 'en' ), array() );
}
