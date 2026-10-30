<?php
/**
 * Özel kod (Pivomart → Özel kod): cihaz başına CSS, sayfa başı/sonu ve cihaz başına JavaScript, yönetim paneli
 * CSS/JS. Değerler yalnız unfiltered_html yetkisiyle ham kaydedilir (Schema 'code'); burada yalnız kapanış etiketi
 * kaçışlanır (yazılan kod etiketin dışına taşmasın).
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** Kayıtlı kod; etiket kapanışı kaçışlı. */
function pm_code( string $key, string $tag ): string {
	$v = trim( (string) Settings::get( 'code.' . $key, '' ) );
	return '' === $v ? '' : (string) preg_replace( '#</(' . $tag . ')#i', '<\\/$1', $v );
}

/** Cihaz başına CSS tek <style> içinde (medya sorgularıyla). */
function pm_custom_css(): string {
	$q   = array(
		'css_global'    => '',
		'css_desktop'   => '(min-width: 1024px)',
		'css_tablet'    => '(min-width: 768px) and (max-width: 1023.98px)',
		'css_landscape' => '(orientation: landscape) and (max-height: 540px) and (max-width: 1023.98px)',
		'css_mobile'    => '(max-width: 767.98px)',
	);
	$out = '';
	foreach ( $q as $k => $mq ) {
		$css = pm_code( $k, 'style' );
		if ( '' !== $css ) {
			$out .= '' === $mq ? $css . "\n" : '@media ' . $mq . " {\n" . $css . "\n}\n";
		}
	}
	return $out;
}

add_action(
	'wp_head',
	static function () {
		$css = pm_custom_css();
		if ( '' !== $css ) {
			echo "<style id=\"pm-custom-css\">\n" . $css . "</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici kodu (unfiltered_html).
		}
		$js = pm_code( 'js_head', 'script' );
		if ( '' !== $js ) {
			echo "<script id=\"pm-custom-js-head\">\n" . $js . "\n</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	},
	99
);

add_action(
	'wp_footer',
	static function () {
		$all  = pm_code( 'js_footer', 'script' );
		$desk = pm_code( 'js_desktop', 'script' );
		$mob  = pm_code( 'js_mobile', 'script' );
		if ( '' === $all . $desk . $mob ) {
			return;
		}
		$out = $all;
		if ( '' !== $desk ) {
			$out .= "\nif (window.matchMedia('(min-width: 1024px)').matches) {\n" . $desk . "\n}";
		}
		if ( '' !== $mob ) {
			$out .= "\nif (window.matchMedia('(max-width: 1023.98px)').matches) {\n" . $mob . "\n}";
		}
		echo "<script id=\"pm-custom-js\">\n" . $out . "\n</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici kodu.
	},
	99
);

add_action(
	'admin_head',
	static function () {
		$css = pm_code( 'css_admin', 'style' );
		if ( '' !== $css ) {
			echo "<style id=\"pm-custom-admin-css\">\n" . $css . "\n</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
);
add_action(
	'admin_footer',
	static function () {
		$js = pm_code( 'js_admin', 'script' );
		if ( '' !== $js ) {
			echo "<script id=\"pm-custom-admin-js\">\n" . $js . "\n</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
);
