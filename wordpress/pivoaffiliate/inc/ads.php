<?php
/**
 * Google AdSense reklam alanları (1.4.0). Ayarlar `ads.*` (panel: Reklam). Her alan `pa_ad( '<anahtar>' )` ile basılır; kodu
 * boşsa, reklam kapalıysa ya da bu sayfa türünde kapalıysa hiçbir şey basılmaz. Hız + CLS:
 * - alan önceden `ads.reserve` / `ads.reserve_mobile` yüksekliğinde yer ayırır (düzen kaymaz);
 * - `ads.lazy`: birim kodu <template> içinde gelir, alan ekrana ~600 px yaklaşınca pa.js kodu canlandırır; adsbygoogle.js
 *   ilk alan canlanınca ya da (otomatik reklamlarda) ilk etkileşimde / 4 sn sonra TEK kez yüklenir;
 * - birim kodundaki adsbygoogle.js yükleyicisi atılır (tema tek kez yükler).
 * /ads.txt: `ads.ads_txt` doluysa tema yayınlar (sunucuda gerçek dosya varsa o geçerlidir).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Sayfa türü: home | list | product | post | page | other. */
function pa_ads_ctx(): string {
	if ( is_front_page() ) {
		return 'home';
	}
	if ( is_singular( 'product' ) ) {
		return 'product';
	}
	if ( is_singular( 'post' ) ) {
		return 'post';
	}
	if ( is_page() ) {
		return 'page';
	}
	if ( is_search() || is_archive() || is_home() ) {
		return 'list';
	}
	return 'other';
}

/** Bu istekte reklam gösterilir mi (açık, bakım/önizleme değil, sayfa türü açık, yönetici gizleme). */
function pa_ads_on(): bool {
	static $on = null;
	if ( null !== $on ) {
		return $on;
	}
	$on = false;
	if ( is_admin() || is_404() || is_feed() || ! pa_opt( 'ads.enabled', false ) || ( function_exists( 'pa_maintenance_on' ) && pa_maintenance_on() ) ) {
		return $on;
	}
	if ( pa_opt( 'ads.hide_admin', false ) && current_user_can( 'edit_posts' ) ) {
		return $on;
	}
	$ctx = pa_ads_ctx();
	$on  = 'other' === $ctx ? true : (bool) pa_opt( 'ads.on_' . $ctx, 'page' !== $ctx );
	return $on;
}

/** Yayıncı kimliği: ayar, yoksa ilk dolu birim kodundaki kimlik. */
function pa_ads_client_id(): string {
	$c = pa_ads_client( (string) pa_opt( 'ads.client', '' ) );
	if ( '' === $c ) {
		foreach ( array_keys( pa_ad_slots() ) as $k ) {
			$c = pa_ads_client_from_code( (string) pa_opt( 'ads.slot_' . $k, '' ) );
			if ( '' !== $c ) {
				break;
			}
		}
	}
	return $c;
}

/** Birim kodu (yükleyici betiği atılmış). */
function pa_ad_code( string $slot ): string {
	$code = (string) pa_opt( 'ads.slot_' . $slot, '' );
	if ( '' === trim( $code ) ) {
		return '';
	}
	return (string) preg_replace( '~<script\b[^>]*\bsrc=["\'][^"\']*adsbygoogle\.js[^"\']*["\'][^>]*>\s*</script>~i', '', $code );
}

/** Reklam alanı HTML'i ('' = basılmaz). $class: yerleşime özel sınıf (ör. ızgara içi). */
function pa_ad_html( string $slot, string $class = '' ): string {
	if ( ! pa_ads_on() ) {
		return '';
	}
	$code = pa_ad_code( $slot );
	if ( '' === $code ) {
		return '';
	}
	// Google: reklamlar içerikten fazla olmamalı → sayfa başına sınır (otomatik reklamlar ayrı, Google yönetir).
	static $count = 0;
	if ( $count >= max( 1, (int) pa_opt( 'ads.max', 5 ) ) ) {
		return '';
	}
	++$count;
	$h     = max( 0, (int) pa_opt( 'ads.reserve', 280 ) );
	$hm    = max( 0, (int) pa_opt( 'ads.reserve_mobile', 250 ) );
	$label = pa_opt( 'ads.label', true ) ? '<span class="pa-ad__l">' . esc_html( pa_t( 'ad_label' ) ) . '</span>' : '';
	$lazy  = (bool) pa_opt( 'ads.lazy', true );
	$open  = '<div class="pa-ad pa-ad--' . esc_attr( str_replace( '_', '-', $slot ) ) . ( '' !== $class ? ' ' . esc_attr( $class ) : '' ) . '"' . ( $lazy ? ' data-pa-ad' : '' ) . ' style="--pa-ad-h:' . $h . 'px;--pa-ad-hm:' . $hm . 'px">';
	// Kod yöneticinin girdiği reklam birimidir (panel/eklenti yetkili kullanıcı; yönetim ekranı unfiltered_html) — olduğu gibi.
	return $open . $label . ( $lazy ? '<template>' . $code . '</template>' : $code ) . '</div>';
}

function pa_ad( string $slot, string $class = '' ): void {
	echo pa_ad_html( $slot, $class ); // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici reklam kodu.
}

/** Metin içi reklam: yalnız üst düzey paragraflar arasına (pa_ads_inject). */
function pa_ads_in_content( string $html, string $slot ): string {
	if ( ! pa_ads_on() || '' === pa_ad_code( $slot ) || str_word_count( wp_strip_all_tags( $html ), 0, 'ÇçĞğİıÖöŞşÜü' ) < (int) pa_opt( 'ads.min_words', 350 ) ) {
		return $html; // içeriği az metinde metin içi reklam yok (değerli envanter)
	}
	$ad = pa_ad_html( $slot, 'pa-ad--inline' );
	if ( '' === $ad ) {
		return $html;
	}
	list( $out ) = pa_ads_inject( $html, '<!--pa-ad-->', (int) pa_opt( 'ads.paragraph', 3 ), (int) pa_opt( 'ads.repeat', 6 ), 2 );
	return str_replace( '<!--pa-ad-->', $ad, $out );
}

// Yükleyici: gecikmeli modda yalnız ayar (pa.js yükler), değilse doğrudan async betik. Otomatik reklam kapalı ve sayfada alan
// yoksa betik hiç yüklenmez (gecikmeli modda pa.js alan görmezse yüklemez).
add_action(
	'wp_head',
	static function () {
		if ( ! pa_ads_on() ) {
			return;
		}
		$client = pa_ads_client_id();
		if ( '' === $client ) {
			return;
		}
		$src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' . rawurlencode( $client );
		if ( pa_opt( 'speed.dns', true ) ) {
			echo '<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>' . "\n";
		}
		if ( pa_opt( 'ads.lazy', true ) ) {
			echo '<script>window.paAds=' . wp_json_encode( array( 'src' => $src, 'auto' => (bool) pa_opt( 'ads.auto', false ) ) ) . ";</script>\n";
			return;
		}
		echo '<script async src="' . esc_url( $src ) . '" crossorigin="anonymous"></script>' . "\n"; // phpcs:ignore WordPress.WP.EnqueuedResources
	},
	5
);

// /ads.txt (sunucuda dosya yoksa WordPress'e düşen istek).
add_action(
	'parse_request',
	static function () {
		$txt = trim( (string) pa_opt( 'ads.ads_txt', '' ) );
		if ( '' === $txt ) {
			return;
		}
		$path = (string) wp_parse_url( isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '', PHP_URL_PATH ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		$base = rtrim( (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH ), '/' );
		if ( $base . '/ads.txt' !== $path ) {
			return;
		}
		nocache_headers();
		header( 'Content-Type: text/plain; charset=utf-8' );
		echo pa_plain( $txt, 4000, true ) . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- düz metin yanıtı.
		exit;
	},
	0
);
