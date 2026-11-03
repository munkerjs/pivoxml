<?php
/**
 * Eski PivoAffiliate'ten (≤0.1.x, Pivomart alt teması) geçiş: tema 1.0.0 ilk etkinleştiğinde, henüz kendi ayarı yoksa
 * Pivomart ayarlarındaki (pm_settings) affiliate değerleri bir kez devralınır (dil, video/tarih/çubuk, ana renkler, bakım
 * modu, `texts.pa_*` geçersiz kılmaları). Pivomart'a çalışma zamanında bağımlılık yoktur; seçenek yoksa hiçbir şey olmaz.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_action( 'after_switch_theme', 'pa_migrate_from_pivomart' );

function pa_migrate_from_pivomart(): void {
	if ( false !== get_option( PA_OPTION, false ) || get_option( 'pa_migrated' ) ) {
		return;
	}
	update_option( 'pa_migrated', 1, false );
	$pm = get_option( 'pm_settings' );
	if ( ! is_array( $pm ) ) {
		return;
	}
	$map    = array(
		'pa.lang'             => 'lang',
		'pa.videos'           => 'product.videos',
		'pa.updated'          => 'product.updated',
		'pa.sticky'           => 'product.sticky',
		'tokens.primary'      => 'tokens.accent', // Pivomart ana rengi (düğmeler) → satın al düğmesi
		'tokens.secondary'    => 'tokens.primary',
		'maintenance.enabled' => 'maintenance.enabled',
	);
	$values = array();
	foreach ( $map as $from => $to ) {
		$v = pa_get_path( $pm, $from );
		if ( null !== $v && '' !== $v ) {
			$values[ $to ] = $v;
		}
	}
	$keys = pa_text_keys();
	foreach ( (array) ( $pm['texts'] ?? array() ) as $k => $v ) {
		if ( is_string( $v ) && '' !== trim( $v ) && in_array( (string) $k, $keys, true ) ) {
			$values[ 'texts.' . $k ] = $v;
		}
	}
	if ( $values ) {
		// Geçersiz tek değer tüm kaydı reddeder → değerleri tek tek dene.
		foreach ( $values as $path => $v ) {
			pa_settings_update( array( $path => $v ) );
		}
	}
}
